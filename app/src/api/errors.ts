export class ApiError extends Error {
  code: string
  status: number
  constructor(code: string, message: string, status = 0) {
    super(message)
    this.code = code
    this.status = status
  }
}

export type Route =
  | "pairs"
  | "book"
  | "email-exists"
  | "bank-name"
  | "submit"
  | "details"
  | "tracking"
  | "mark-paid"
  | "clear-paid"
  | "cancel"
  | "receipts"
