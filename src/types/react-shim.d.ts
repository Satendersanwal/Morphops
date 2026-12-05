/**
 * Minimal, strict-enough typings for the parts of React 19 that MorphOps uses.
 *
 * Why this exists: the offline build machine had React 19 installed but not @types/react,
 * and could not reach the npm registry. Rather than ship code that was never type-checked,
 * we type-check against this shim. Component props, hooks and events are fully typed;
 * intrinsic HTML attributes are intentionally permissive. To switch to the official types:
 * `npm i -D @types/react @types/react-dom` and delete this file. (See DECISIONS.md.)
 */

declare module 'react' {
  export type Key = string | number | bigint;
  export interface ReactElement<P = unknown> {
    type: unknown;
    props: P;
    key: string | null;
  }
  export type ReactNode =
    | ReactElement
    | string
    | number
    | bigint
    | boolean
    | null
    | undefined
    | Iterable<ReactNode>;
  export type FC<P = Record<string, never>> = (props: P) => ReactNode;
  export type Dispatch<A> = (value: A) => void;
  export type SetStateAction<S> = S | ((prev: S) => S);
  export interface RefObject<T> {
    current: T;
  }
  export type Ref<T> = RefObject<T | null> | ((instance: T | null) => void) | null;
  export type DependencyList = readonly unknown[];
  export type EffectCallback = () => void | (() => void);

  export function useState<S>(initial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  export function useEffect(effect: EffectCallback, deps?: DependencyList): void;
  export function useLayoutEffect(effect: EffectCallback, deps?: DependencyList): void;
  export function useMemo<T>(factory: () => T, deps: DependencyList): T;
  export function useCallback<T extends (...args: never[]) => unknown>(
    cb: T,
    deps: DependencyList,
  ): T;
  export function useRef<T>(initial: T): RefObject<T>;
  export function useId(): string;
  export function useReducer<S, A>(reducer: (s: S, a: A) => S, initial: S): [S, Dispatch<A>];
  export function useDeferredValue<T>(value: T): T;
  export function useSyncExternalStore<T>(
    subscribe: (onChange: () => void) => () => void,
    getSnapshot: () => T,
    getServerSnapshot?: () => T,
  ): T;
  export interface Context<T> {
    Provider: FC<{ value: T; children?: ReactNode }>;
  }
  export function createContext<T>(value: T): Context<T>;
  export function useContext<T>(ctx: Context<T>): T;
  export function memo<P>(component: FC<P>): FC<P>;
  export const Fragment: FC<{ children?: ReactNode }>;
  export interface ErrorInfo {
    componentStack?: string | null;
  }
  export class Component<P = Record<string, never>, S = Record<string, never>> {
    constructor(props: P);
    readonly props: Readonly<P>;
    state: Readonly<S>;
    setState(state: Partial<S>): void;
    render(): ReactNode;
  }
  export const StrictMode: FC<{ children?: ReactNode }>;

  export type CSSProperties = { [key: string]: string | number | undefined };

  export interface SyntheticEvent<T = Element, E = Event> {
    currentTarget: T;
    target: EventTarget;
    nativeEvent: E;
    defaultPrevented: boolean;
    preventDefault(): void;
    stopPropagation(): void;
  }
  export interface KeyboardEvent<T = Element> extends SyntheticEvent<T, globalThis.KeyboardEvent> {
    key: string;
    code: string;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
    repeat: boolean;
  }
  export interface MouseEvent<T = Element> extends SyntheticEvent<T, globalThis.MouseEvent> {
    clientX: number;
    clientY: number;
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
  }
  export interface PointerEvent<T = Element> extends MouseEvent<T> {
    pointerId: number;
    pointerType: string;
  }
  export interface DragEvent<T = Element> extends MouseEvent<T> {
    dataTransfer: DataTransfer;
  }
  export interface ChangeEvent<T = Element> extends SyntheticEvent<T> {
    target: EventTarget & T;
  }
  export interface FormEvent<T = Element> extends SyntheticEvent<T> {}
  export interface UIEvent<T = Element> extends SyntheticEvent<T> {}
  export interface FocusEvent<T = Element> extends SyntheticEvent<T, globalThis.FocusEvent> {
    relatedTarget: EventTarget | null;
  }
}

declare module 'react/jsx-runtime' {
  export const jsx: unknown;
  export const jsxs: unknown;
  export const Fragment: unknown;
}

declare module 'react-dom/client' {
  import type { ReactNode } from 'react';
  export interface Root {
    render(node: ReactNode): void;
    unmount(): void;
  }
  export function createRoot(container: Element): Root;
}

declare module 'react-dom' {
  import type { ReactNode } from 'react';
  export function flushSync<R>(fn: () => R): R;
  export function createPortal(children: ReactNode, container: Element): ReactNode;
}

declare module '*.css';

declare namespace JSX {
  type Element = import('react').ReactElement;
  type ElementType =
    | string
    | ((props: never) => import('react').ReactNode)
    | (abstract new (props: never) => { render(): import('react').ReactNode });
  interface ElementChildrenAttribute {
    children: unknown;
  }
  interface IntrinsicAttributes {
    key?: import('react').Key | null;
  }
  interface IntrinsicElements {
    // Permissive by design (see header). Component props remain strictly typed.
    [elemName: string]: Record<string, unknown>;
  }
}
