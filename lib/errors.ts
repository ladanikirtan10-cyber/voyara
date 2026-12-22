export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message)
  }
}
export const notConfigured = (what: string, env: string) =>
  new AppError('not_configured', `${what} is not connected. Set ${env} on the server to enable it.`, 503)
