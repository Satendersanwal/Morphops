/** Widget registry: widget id (from the domain config) → React component. */
import type { FC } from 'react';
import {
  BankHealth,
  CitySplit,
  ErrorCodes,
  FailureRate,
  KpiFailed,
  KpiLatency,
  KpiSuccess,
  KpiVolume,
  LiveFeed,
  MethodMix,
  TopMerchants,
  VolumeTrend,
  type WidgetProps,
} from './overview.tsx';
import {
  FailedTxns,
  FailureHeatmap,
  IncidentLog,
  RelatedEvents,
  Resolution,
  RootCause,
} from './investigate.tsx';
import { FraudCaseView, FraudQueue, RiskSignals } from './fraud.tsx';
import { ReconExpected, ReconMismatches, ReconSettled, ReconSummary } from './recon.tsx';
import { ExecKpis, ExecNarrative } from './exec.tsx';

export const WIDGETS: Record<string, FC<WidgetProps>> = {
  'kpi-volume': KpiVolume,
  'kpi-success': KpiSuccess,
  'kpi-failed': KpiFailed,
  'kpi-latency': KpiLatency,
  'volume-trend': VolumeTrend,
  'failure-rate': FailureRate,
  'failed-txns': FailedTxns,
  'root-cause': RootCause,
  'failure-heatmap': FailureHeatmap,
  'error-codes': ErrorCodes,
  'related-events': RelatedEvents,
  'bank-health': BankHealth,
  resolution: Resolution,
  'incident-log': IncidentLog,
  'method-mix': MethodMix,
  'top-merchants': TopMerchants,
  'city-split': CitySplit,
  'live-feed': LiveFeed,
  'fraud-queue': FraudQueue,
  'fraud-case': FraudCaseView,
  'risk-signals': RiskSignals,
  'recon-summary': ReconSummary,
  'recon-mismatches': ReconMismatches,
  'recon-expected': ReconExpected,
  'recon-settled': ReconSettled,
  'exec-kpis': ExecKpis,
  'exec-narrative': ExecNarrative,
};
