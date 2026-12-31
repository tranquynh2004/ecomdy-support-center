export const urgencyRuleSeedData = [
  {
    id: 'ur-pay-failed',
    category: 'payment',
    text: 'Payment charged twice or failed',
    urgency: 'urgent',
    examples: [
      'I was charged twice for one top-up',
      'My card payment failed',
      'Every card top-up gets declined',
    ],
  },
  {
    id: 'ur-ads-stopped',
    category: 'ads',
    text: 'Ads stopped after a payment',
    urgency: 'urgent',
    examples: [
      'My ads stopped running after I paid',
      'Campaigns paused even though the payment went through',
    ],
  },
  {
    id: 'ur-balance',
    category: 'balance',
    text: 'Balance not updated after a top-up',
    urgency: 'urgent',
    examples: [
      "My top-up isn't in my balance",
      'Bank transfer top-up still missing',
      'Top-up stuck as pending',
    ],
  },
  {
    id: 'ur-teammate',
    category: 'accounts',
    text: "Can't add a teammate",
    urgency: 'normal',
    examples: ['How do I add my teammate to the ad account?', 'Teammate invite never arrived'],
  },
  {
    id: 'ur-howto',
    category: 'other',
    text: 'How-to question',
    urgency: 'low',
    examples: [
      'How do I change my ad account time zone?',
      'Which service should I start with?',
      'How do I export a report?',
    ],
  },
  {
    id: 'ur-blocked',
    category: 'accounts',
    text: 'Account blocked or suspended',
    urgency: 'urgent',
    examples: [
      'My account was blocked',
      'Ad account suspended with no reason',
      "I'd like to appeal a block",
    ],
  },
  {
    id: 'ur-billing',
    category: 'payment',
    text: 'Invoice, refund or billing details',
    urgency: 'normal',
    examples: [
      'I need an invoice with my tax number',
      'Refund my unused balance',
      "Can't download last month's invoice",
    ],
  },
  {
    id: 'ur-feedback',
    category: 'other',
    text: 'Feedback or idea',
    urgency: 'low',
    examples: ["It'd be great if…", 'Suggestion for the dashboard'],
  },
  {
    id: 'ur-before-buying',
    category: 'other',
    text: 'Before buying',
    urgency: 'low',
    examples: ['Which plan should I pick?', 'How much does it cost?'],
  },
  {
    id: 'ur-other',
    category: 'other',
    text: 'Other',
    urgency: 'normal',
    examples: [
      'Dashboard keeps logging me out',
      'Pixel not tracking purchases',
      "The dashboard won't load on my phone",
    ],
  },
] as const;

export const teamSettingsSeedData = [
  { scope: 'ecomdy' as const, partnerId: null },
  { scope: 'partner' as const, partnerId: 'pt-bright' },
  { scope: 'partner' as const, partnerId: 'pt-nova' },
].map(({ scope, partnerId }) => ({
  scope,
  partnerId,
  seedKey: `kelly:team-settings:${scope === 'ecomdy' ? 'ecomdy' : partnerId}`,
  replyHours: { urgent: 1, normal: 4, low: 24 },
  rules: {
    pings: { newRequest: true, customerReplied: true, sentBack: true, escalatedIn: true },
    pingWho: 'owner' as const,
    autoEscalate: true,
    autoEscalateHours: 8,
    whoCanEscalate: 'admins' as const,
  },
  chatbot: {
    greeting: 'Hi! How can we help today?',
    tone: 'friendly' as const,
    replyInCustomerLanguage: true,
    questionLimit: 10,
    handOverWhen: { asksForPerson: true, urgentRule: true, seemsUpset: true },
    outsideHoursMessage:
      "Our team replies Monday to Friday from 9:00. We'll answer you right here.",
    onlyFromKnowledge: true,
    alwaysHandOverTopics: ['Refunds', 'Unblocking accounts', 'Appeals'],
    askRatingWhenSolved: true,
    askEmail: 'handover' as const,
  },
}));
