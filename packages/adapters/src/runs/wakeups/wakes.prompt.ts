export function ticketWakePrompt(ticket: string): string {
  return `Work on ticket ${ticket}. Read it with ticket_get. Keep progress in ticket comments and update its status with ticket_update. Use ask or approval cards when user input is needed.`;
}

export function purchaseWakePrompt(purchaseId: string, status: string): string {
  return `Purchase ${purchaseId} is ${status}. Use purchase_status to continue.`;
}

export function mediaVideoWakePrompt(jobId: string, completed: boolean): string {
  return completed
    ? `Video job ${jobId} finished and is attached to the chat.`
    : `Video job ${jobId} failed. Do not resubmit unless the user asks.`;
}
