/** Ngữ cảnh giao dịch cục bộ, cùng dạng `TxContext` mà use case quét của TV1 truyền xuống. */
export interface TxContext {
  readonly txId: string;
}

export interface TransactionManagerPort {
  runInTransaction<T>(fn: (tx: TxContext) => Promise<T>): Promise<T>;
}
