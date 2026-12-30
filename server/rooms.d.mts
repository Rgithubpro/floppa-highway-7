export interface Seat { id: string; close(): void; message(m: unknown): boolean }
export function newCode(): string;
export function text(v: unknown, n: number): string;
export function profile(m: unknown): { name: string; car: string; build: Record<string, unknown> };
export function createRooms(code?: () => string): { connect(send: (m: unknown) => void): Seat };
