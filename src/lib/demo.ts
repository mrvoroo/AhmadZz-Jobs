import type { Payload } from './types'

// Fictional sample data, shown only until the app is connected to your Google Sheet.
export function demoData(): Payload {
  const d = (n: number) => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10)
  const apps = [
    ['Nova Retail Group', 'Odoo Functional Consultant', 'Interview', 0, 'Riyadh', 'Saudi Arabia', 'Odoo', 9],
    ['Cedar Cloud', 'Oracle Fusion SCM Consultant', 'Applied', 1, 'Riyadh', 'Saudi Arabia', 'Oracle', 7],
    ['Atlas AI Labs', 'Junior AI Engineer', 'Replied', 1, 'Riyadh', 'Saudi Arabia', 'AI', 8],
    ['Delta Systems', 'ERP Business Analyst', 'Applied', 2, 'Jeddah', 'Saudi Arabia', 'ERP', 6],
    ['Sahara Tech', 'Frontend Developer (React)', 'Rejected', 3, 'Cairo', 'Egypt', 'Frontend', 6],
    ['Orbit Logistics', 'Supply Chain Systems Analyst', 'Applied', 3, 'Dammam', 'Saudi Arabia', 'Oracle', 7],
    ['Palm Digital', 'AI Automation Specialist', 'Applied', 4, 'Riyadh', 'Saudi Arabia', 'AI', 8],
    ['Nile Foods', 'Odoo Implementer', 'Applied', 5, 'Cairo', 'Egypt', 'Odoo', 7],
  ] as const
  return {
    applications: apps.map((a, i) => ({
      ID: i + 1, Company: a[0], Role: a[1], Status: a[2], Date: d(a[3]), Location: a[4], Country: a[5], Track: a[6],
      CV: a[6] + ' CV', Source: i % 2 ? 'LinkedIn Easy Apply' : 'Workable', Fit: a[7],
      Why: 'Sample entry (demo mode). Connect your Google Sheet to see your real applications.',
      JobURL: '', CompanySite: '', Notes: '', LastUpdate: d(a[3]),
    })),
    emails: [
      {
        ID: 'demo1', Date: new Date().toISOString(), From: 'Sara (Nova Retail Group) <careers@example.com>',
        Subject: 'Interview invitation: Odoo Functional Consultant', Snippet: 'We would like to invite you to a 30-minute call this week. Please share your availability.',
        Company: 'Nova Retail Group', AppID: 1, Category: 'Interview', NeedsReply: 'Yes', ThreadId: '', MessageId: '', DraftId: '',
        DraftText: 'Dear Sara,\n\nThank you for reaching out. I would be glad to meet. I am available Sunday to Thursday and can adjust to any time that suits your team.\n\nBest regards,\nAhmed',
        ReplyStatus: 'Pending', Link: '',
      },
      {
        ID: 'demo2', Date: d(1), From: 'Atlas AI Labs <no-reply@example.com>', Subject: 'We received your application',
        Snippet: 'Thank you for applying. Our team will review your profile.', Company: 'Atlas AI Labs', AppID: 3, Category: 'Confirmation',
        NeedsReply: 'No', ThreadId: '', MessageId: '', DraftId: '', DraftText: '', ReplyStatus: 'Not needed', Link: '',
      },
    ],
    activity: [
      { Date: new Date().toISOString(), Event: 'New email (Interview) from Nova Retail Group' },
      { Date: d(1), Event: 'Applied to 8 jobs' },
    ],
    updatedAt: new Date().toISOString(),
  }
}
