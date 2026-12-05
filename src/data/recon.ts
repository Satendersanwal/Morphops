/**
 * Settlement reconciliation for yesterday's batches.
 *
 * Expected side: our ledger — every successful payment yesterday, net of the contracted MDR.
 * Settled side: the banks' settlement files. The files are synthesised from the ledger with
 * seeded perturbations (missing credits, a mis-applied fee rate on one batch, duplicates and
 * an unknown credit). The reconciliation itself is a real join + classification.
 */
import { hashSeed, mulberry32 } from './prng.ts';
import { MDR, bankLabel, methodLabel, type Txn } from './model.ts';

export interface LedgerLine {
  txnId: string;
  bank: string;
  method: string;
  gross: number;
  net: number;
}

export interface BankFileLine {
  ref: string;
  txnId: string | null;
  bank: string;
  method: string;
  net: number;
}

export type MismatchKind =
  | 'missing-in-bank'
  | 'amount-mismatch'
  | 'duplicate'
  | 'unexpected-credit';

export interface Mismatch {
  id: string;
  kind: MismatchKind;
  txnId: string | null;
  bank: string;
  method: string;
  expected: number;
  settled: number;
  diff: number;
  note: string;
}

export interface Batch {
  key: string;
  bank: string;
  method: string;
  label: string;
  expectedCount: number;
  expectedNet: number;
  settledCount: number;
  settledNet: number;
  diff: number;
  mismatches: number;
}

export interface Reconciliation {
  date: string;
  ledger: LedgerLine[];
  bankFile: BankFileLine[];
  mismatches: Mismatch[];
  batches: Batch[];
  totals: { expected: number; settled: number; diff: number; matched: number; lines: number };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildBankFile(ledger: LedgerLine[], date: string): BankFileLine[] {
  const rng = mulberry32(hashSeed(date, 'settlement'));
  const out: BankFileLine[] = [];
  let ref = 0;
  for (const l of ledger) {
    const r = rng();
    if (r < 0.006) continue; // bank never credited this payment
    let net = l.net;
    // One batch (Axis Bank netbanking) applied 1.5% instead of the contracted 1.2%.
    if (l.bank === 'AXIS' && l.method === 'NETBANKING') net = round2(l.gross * (1 - 0.015));
    else if (r < 0.009) net = round2(l.net - (1 + Math.floor(rng() * 40))); // short-paid
    out.push({
      ref: `SF${(++ref).toString().padStart(6, '0')}`,
      txnId: l.txnId,
      bank: l.bank,
      method: l.method,
      net,
    });
    if (rng() < 0.0012)
      out.push({
        ref: `SF${(++ref).toString().padStart(6, '0')}`,
        txnId: l.txnId,
        bank: l.bank,
        method: l.method,
        net,
      });
  }
  // Credits the bank says it paid but we have no record of.
  for (let i = 0; i < 3; i++) {
    const bank = ['SBI', 'PNB', 'KOTAK'][i]!;
    out.push({
      ref: `SF${(++ref).toString().padStart(6, '0')}`,
      txnId: null,
      bank,
      method: 'UPI',
      net: round2(500 + rng() * 9000),
    });
  }
  return out;
}

export function reconcile(yesterday: Txn[], date: string): Reconciliation {
  const ledger: LedgerLine[] = yesterday
    .filter((t) => t.status === 'success')
    .map((t) => ({
      txnId: t.id,
      bank: t.bank,
      method: t.method,
      gross: t.amount,
      net: round2(t.amount * (1 - MDR[t.method])),
    }));
  const bankFile = buildBankFile(ledger, date);

  const settledById = new Map<string, BankFileLine[]>();
  for (const b of bankFile)
    if (b.txnId) settledById.set(b.txnId, [...(settledById.get(b.txnId) ?? []), b]);

  const mismatches: Mismatch[] = [];
  let matched = 0;
  for (const l of ledger) {
    const lines = settledById.get(l.txnId) ?? [];
    if (lines.length === 0) {
      mismatches.push({
        id: `mm-${l.txnId}`,
        kind: 'missing-in-bank',
        txnId: l.txnId,
        bank: l.bank,
        method: l.method,
        expected: l.net,
        settled: 0,
        diff: -l.net,
        note: 'No credit in bank file',
      });
      continue;
    }
    const first = lines[0]!;
    if (Math.abs(first.net - l.net) > 0.01) {
      const impliedFee = 1 - first.net / l.gross;
      mismatches.push({
        id: `mm-${l.txnId}`,
        kind: 'amount-mismatch',
        txnId: l.txnId,
        bank: l.bank,
        method: l.method,
        expected: l.net,
        settled: first.net,
        diff: round2(first.net - l.net),
        note:
          Math.abs(impliedFee - MDR[l.method as keyof typeof MDR]) > 0.001
            ? `Fee applied ${(impliedFee * 100).toFixed(2)}% vs contracted ${((MDR[l.method as keyof typeof MDR] ?? 0) * 100).toFixed(2)}%`
            : 'Short credit',
      });
    } else matched += 1;
    for (const dup of lines.slice(1)) {
      mismatches.push({
        id: `mm-dup-${dup.ref}`,
        kind: 'duplicate',
        txnId: l.txnId,
        bank: l.bank,
        method: l.method,
        expected: 0,
        settled: dup.net,
        diff: dup.net,
        note: `Duplicate credit (${dup.ref})`,
      });
    }
  }
  for (const b of bankFile.filter((x) => !x.txnId)) {
    mismatches.push({
      id: `mm-${b.ref}`,
      kind: 'unexpected-credit',
      txnId: null,
      bank: b.bank,
      method: b.method,
      expected: 0,
      settled: b.net,
      diff: b.net,
      note: `Unknown credit ${b.ref}`,
    });
  }
  mismatches.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const batchMap = new Map<string, Batch>();
  const batch = (bank: string, method: string) => {
    const key = `${bank}|${method}`;
    let b = batchMap.get(key);
    if (!b) {
      b = {
        key,
        bank,
        method,
        label: `${bankLabel(bank)} · ${methodLabel(method)}`,
        expectedCount: 0,
        expectedNet: 0,
        settledCount: 0,
        settledNet: 0,
        diff: 0,
        mismatches: 0,
      };
      batchMap.set(key, b);
    }
    return b;
  };
  for (const l of ledger) {
    const b = batch(l.bank, l.method);
    b.expectedCount += 1;
    b.expectedNet += l.net;
  }
  for (const s of bankFile) {
    const b = batch(s.bank, s.method);
    b.settledCount += 1;
    b.settledNet += s.net;
  }
  for (const m of mismatches) batch(m.bank, m.method).mismatches += 1;
  const batches = [...batchMap.values()]
    .map((b) => ({
      ...b,
      expectedNet: round2(b.expectedNet),
      settledNet: round2(b.settledNet),
      diff: round2(b.settledNet - b.expectedNet),
    }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

  const expected = round2(ledger.reduce((s, l) => s + l.net, 0));
  const settled = round2(bankFile.reduce((s, l) => s + l.net, 0));
  return {
    date,
    ledger,
    bankFile,
    mismatches,
    batches,
    totals: { expected, settled, diff: round2(settled - expected), matched, lines: ledger.length },
  };
}
