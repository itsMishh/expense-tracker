export class UndoStack<T> {
  private stack: T[] = [];

  constructor(private readonly limit = 20) {}

  push(action: T): void {
    this.stack.push(action);
    if (this.stack.length > this.limit) this.stack.shift();
  }

  pop(): T | null {
    return this.stack.pop() ?? null;
  }

  get canUndo(): boolean {
    return this.stack.length > 0;
  }

  clear(): void {
    this.stack = [];
  }
}
