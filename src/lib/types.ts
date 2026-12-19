export type Status = 'Applied' | 'Replied' | 'Interview' | 'Offer' | 'Rejected' | 'Draft' | string

export interface Application {
  ID: number | string
  Company: string
  Role: string
  Status: Status
  Date: string
  Location: string
  Country: string
  Track: string
  CV: string
  Source: string
  Fit: number
  Why: string
  JobURL: string
  CompanySite: string
  Notes: string
  LastUpdate: string
}

export interface Email {
  ID: string
  Date: string
  From: string
  Subject: string
  Snippet: string
  Company: string
  AppID: string | number
  Category: string
  NeedsReply: string
  ThreadId: string
  MessageId: string
  DraftId: string
  DraftText: string
  ReplyStatus: string
  Link: string
}

export interface Activity {
  Date: string
  Event: string
}

export interface Payload {
  applications: Application[]
  emails: Email[]
  activity: Activity[]
  telegram?: boolean
  updatedAt: string
}

export const STATUS_AR: Record<string, string> = {
  Applied: 'تم التقديم',
  Replied: 'ردّوا',
  Interview: 'مقابلة',
  Offer: 'عرض',
  Rejected: 'مرفوض',
  Draft: 'مسودة',
}

export const STATUS_COLOR: Record<string, string> = {
  Applied: '#60a5fa',
  Replied: '#a78bfa',
  Interview: '#34d399',
  Offer: '#fbbf24',
  Rejected: '#f87171',
  Draft: '#94a3b8',
}

export const CATEGORY_AR: Record<string, string> = {
  Interview: 'مقابلة',
  Offer: 'عرض وظيفي',
  Rejection: 'رفض',
  Question: 'سؤال',
  Assessment: 'اختبار',
  Confirmation: 'تأكيد استلام',
  Info: 'معلومة',
}

export const TRACK_AR: Record<string, string> = {
  Odoo: 'أودو',
  Oracle: 'أوراكل',
  AI: 'ذكاء اصطناعي',
  ERP: 'أنظمة تخطيط الموارد',
  Frontend: 'تطوير الواجهات',
}
