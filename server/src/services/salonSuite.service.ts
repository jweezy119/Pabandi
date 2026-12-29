import { CustomError } from '../middleware/errorHandler';

export interface SalonField {
  name: string;
  label: string;
  type: 'text' | 'longText' | 'number' | 'currency' | 'date' | 'boolean' | 'select' | 'email' | 'phone' | 'link';
  options?: string[];
  required?: boolean;
}

export interface SalonSuiteObject {
  key: string;
  name: string;
  pluralName: string;
  icon: string;
  color: string;
  position: number;
  fields: SalonField[];
}

/**
 * The Salon & Beauty blueprint is seven objects, not one appointment blob.
 * Keeping guests, services, appointments, staff, bridal deals, waitlist and
 * reminders separate is what lets the Today board, bridal kanban and waitlist
 * recovery act on the same real records instead of a single flattened form.
 *
 * Field names are stable keys used by the board and public Magic Link. Renaming
 * a label in the builder must not silently break those keys; the names are set
 * explicitly here.
 */
export const SALON_SUITE: SalonSuiteObject[] = [
  {
    key: 'guests',
    name: 'Guest',
    pluralName: 'Guests',
    icon: '👤',
    color: '#C77B9B',
    position: 10,
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'whatsapp_phone', label: 'WhatsApp phone', type: 'phone' },
      { name: 'family_group_link', label: 'Family / group link', type: 'link' },
      { name: 'preferred_stylist', label: 'Preferred stylist', type: 'text' },
      { name: 'color_formula', label: 'Color formula', type: 'longText' },
      { name: 'allergies', label: 'Allergies / sensitivities', type: 'longText' },
      { name: 'bridal_history', label: 'Bridal history', type: 'longText' },
      { name: 'last_visit', label: 'Last visit', type: 'date' },
      { name: 'next_visit', label: 'Next visit', type: 'date' },
      { name: 'notes', label: 'Notes', type: 'longText' },
    ],
  },
  {
    key: 'services',
    name: 'Service Menu',
    pluralName: 'Service Menu',
    icon: '✨',
    color: '#D9A854',
    position: 20,
    fields: [
      { name: 'service_name', label: 'Service name', type: 'text', required: true },
      { name: 'category', label: 'Category', type: 'select', options: ['Bridal', 'Party Makeup', 'Hair', 'Color', 'Skin', 'Nails', 'Waxing'] },
      { name: 'price_pkr', label: 'Price PKR', type: 'currency' },
      { name: 'duration_min', label: 'Duration (min)', type: 'number' },
      { name: 'buffer_min', label: 'Buffer (min)', type: 'number' },
      { name: 'deposit_rule', label: 'Deposit rule (fixed PKR or %)', type: 'text' },
      { name: 'required_chair_room', label: 'Required chair / room', type: 'text' },
      { name: 'add_ons', label: 'Add-ons', type: 'longText' },
      { name: 'active', label: 'Active', type: 'boolean' },
    ],
  },
  {
    key: 'appointments',
    name: 'Appointment',
    pluralName: 'Appointments',
    icon: '🗓️',
    color: '#C77B9B',
    position: 30,
    fields: [
      { name: 'guest_name', label: 'Guest name', type: 'text', required: true },
      { name: 'guest_phone', label: 'WhatsApp phone', type: 'phone' },
      { name: 'service', label: 'Service', type: 'text', required: true },
      { name: 'stylist', label: 'Stylist', type: 'text' },
      { name: 'stylist_id', label: 'Stylist ID', type: 'text' },
      { name: 'chair', label: 'Chair / room', type: 'text' },
      { name: 'start_at', label: 'Start', type: 'date' },
      { name: 'end_at', label: 'End', type: 'date' },
      { name: 'start_time', label: 'Start time', type: 'text' },
      { name: 'end_time', label: 'End time', type: 'text' },
      { name: 'status', label: 'Status', type: 'select', options: ['Inquiry', 'Deposit Pending', 'Confirmed', 'Checked In', 'In Chair', 'Completed', 'Cancelled', 'No-Show'] },
      { name: 'deposit_status', label: 'Deposit status', type: 'select', options: ['NONE', 'DEPOSIT_PENDING', 'CONFIRMED', 'PAID', 'CASH_AT_SALON', 'Pending', 'Paid', 'Confirmed', 'Cash at Salon'] },
      { name: 'payment_mode', label: 'Payment mode', type: 'select', options: ['Cash at Salon', 'Raast', 'JazzCash', 'EasyPaisa'] },
      { name: 'deposit_amount', label: 'Deposit amount PKR', type: 'currency' },
      { name: 'deposit_paid', label: 'Deposit paid', type: 'boolean' },
      { name: 'arrival_late', label: 'Arrival / late flag', type: 'boolean' },
      { name: 'rebook_next', label: 'Rebook next date', type: 'date' },
      { name: 'bridal_priority', label: 'Bridal priority', type: 'boolean' },
      { name: 'ref_code', label: 'Ref code', type: 'text' },
      { name: 'receipt_ref', label: 'Receipt reference', type: 'text' },
      { name: 'receipt_file_name', label: 'Receipt file', type: 'text' },
      { name: 'recovered_by_waitlist', label: 'Recovered by waitlist', type: 'boolean' },
      { name: 'recovered_amount_pkr', label: 'Recovered amount PKR', type: 'currency' },
      { name: 'recovery_fee_percent', label: 'Recovery fee percent', type: 'number' },
      { name: 'recovery_status', label: 'Recovery status', type: 'select', options: ['Not applicable', 'Open', 'Claimed', 'Closed'] },
      { name: 'billing_entry_id', label: 'Billing entry ID', type: 'text' },
      { name: 'billing_status', label: 'Billing status', type: 'select', options: ['FREE_PILOT', 'PREPAID_CREDIT', 'UNBILLED'] },
      { name: 'notes', label: 'Notes', type: 'longText' },
    ],
  },
  {
    key: 'stylists',
    name: 'Stylist / Chair',
    pluralName: 'Stylists & Chairs',
    icon: '💇',
    color: '#8A9A7B',
    position: 40,
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true },
      { name: 'role', label: 'Role', type: 'select', options: ['Stylist', 'Chair', 'Coordinator', 'Owner'] },
      { name: 'phone', label: 'Phone / WhatsApp', type: 'phone' },
      { name: 'email', label: 'Email', type: 'email' },
      { name: 'claim_link', label: 'Claim link', type: 'link' },
      { name: 'is_demo', label: 'Example / demo', type: 'boolean' },
      { name: 'skills', label: 'Skills', type: 'longText' },
      { name: 'work_days', label: 'Work days', type: 'text' },
      { name: 'hours', label: 'Hours', type: 'text' },
      { name: 'chair_room_type', label: 'Chair / room type', type: 'text' },
      { name: 'user_id', label: 'User ID', type: 'text' },
      { name: 'active', label: 'Active', type: 'boolean' },
    ],
  },
  {
    key: 'bridal',
    name: 'Bridal / Event',
    pluralName: 'Bridal & Events',
    icon: '👰',
    color: '#B98AA8',
    position: 50,
    fields: [
      { name: 'guest_name', label: 'Guest name', type: 'text', required: true },
      { name: 'guest_phone', label: 'WhatsApp phone', type: 'phone' },
      { name: 'event_date', label: 'Event date', type: 'date' },
      { name: 'package_items', label: 'Package items', type: 'longText' },
      { name: 'trial_date', label: 'Trial date', type: 'date' },
      { name: 'total_pkr', label: 'Total PKR', type: 'currency' },
      { name: 'advance_deposit', label: 'Advance deposit PKR', type: 'currency' },
      { name: 'balance', label: 'Balance PKR', type: 'currency' },
      { name: 'pipeline_stage', label: 'Pipeline stage', type: 'select', options: ['Inquiry', 'Trial', 'Advance Deposit', 'Confirmed', 'Event Day', 'Completed'] },
      { name: 'notes', label: 'Notes', type: 'longText' },
    ],
  },
  {
    key: 'waitlist',
    name: 'Waitlist',
    pluralName: 'Waitlist',
    icon: '⏳',
    color: '#D9A854',
    position: 60,
    fields: [
      { name: 'guest_name', label: 'Guest name', type: 'text', required: true },
      { name: 'guest_phone', label: 'WhatsApp phone', type: 'phone' },
      { name: 'desired_service', label: 'Desired service', type: 'text' },
      { name: 'desired_stylist', label: 'Desired stylist', type: 'text' },
      { name: 'preferred_window', label: 'Preferred window', type: 'text' },
      { name: 'last_minute', label: 'Last-minute flag', type: 'boolean' },
      { name: 'status', label: 'Status', type: 'select', options: ['Waiting', 'Offered', 'Claimed', 'Expired'] },
      { name: 'notes', label: 'Notes', type: 'longText' },
    ],
  },
  {
    key: 'reminders',
    name: 'Reminder',
    pluralName: 'Reminders',
    icon: '🔔',
    color: '#8A9A7B',
    position: 70,
    fields: [
      { name: 'appointment_id', label: 'Appointment ID', type: 'text' },
      { name: 'guest_name', label: 'Guest name', type: 'text' },
      { name: 'template', label: 'Template', type: 'select', options: ['Booking confirmation + deposit link', 'Day-before reminder', 'Deposit reminder', 'Waitlist slot opening', 'Post-visit review + rebook'] },
      { name: 'channel', label: 'Channel', type: 'select', options: ['WhatsApp', 'SMS', 'Email'] },
      { name: 'send_at', label: 'Send at', type: 'date' },
      { name: 'status', label: 'Status', type: 'select', options: ['Draft', 'Scheduled', 'Sent', 'Failed'] },
      { name: 'notes', label: 'Notes', type: 'longText' },
    ],
  },
];

const SUITE_NAMES = SALON_SUITE.map((object) => object.pluralName);

export async function applySalonSuite(
  prisma: any,
  businessId: string,
): Promise<{
  objects: any[];
  created: number;
  reused: number;
  idempotent: boolean;
}> {
  const existing = await prisma.crmObjectDefinition.findMany({
    where: {
      OR: [{ businessId }, { serviceBusinessId: businessId }],
      pluralName: { in: SUITE_NAMES },
    },
    include: { fields: { orderBy: { position: 'asc' } } },
  });

  const byName = new Map(existing.map((object: any) => [object.pluralName, object]));
  const toCreate = SALON_SUITE.filter((spec) => !byName.has(spec.pluralName));
  const suiteCount = existing.length + toCreate.length;

  if (suiteCount > SALON_SUITE.length) {
    throw new CustomError(
      'Free plan limit reached for the Salon & Beauty suite. Upgrade to add the missing objects.',
      402,
    );
  }

  const created = toCreate.length
    ? await prisma.$transaction(
        toCreate.map((spec) =>
          prisma.crmObjectDefinition.create({
            data: {
              name: spec.name,
              pluralName: spec.pluralName,
              icon: spec.icon,
              color: spec.color,
              description: 'Salon & Beauty vertical object.',
              position: spec.position,
              blueprintId: 'salon',
              vertical: 'salon',
              businessId,
              serviceBusinessId: businessId,
              fields: {
                create: spec.fields.map((field, index) => ({
                  name: field.name,
                  label: field.label,
                  type: field.type,
                  options: field.options,
                  required: Boolean(field.required),
                  position: index,
                })),
              },
            },
          }),
        ),
      )
    : [];

  const objects = await prisma.crmObjectDefinition.findMany({
    where: {
      OR: [{ businessId }, { serviceBusinessId: businessId }],
      pluralName: { in: SUITE_NAMES },
    },
    include: { fields: { orderBy: { position: 'asc' } } },
    orderBy: { position: 'asc' },
  });

  // Additive nullable migration: new businesses get the full suite on create;
  // existing salons get the new optional stylist fields without a destructive
  // data migration. Old records simply leave the new fields null/undefined.
  const syncedObjects = await Promise.all(
    objects.map(async (object: any) => {
      const spec = SALON_SUITE.find((entry) => entry.pluralName === object.pluralName);
      if (!spec) return object;
      const existingFields = Array.isArray(object.fields) ? object.fields : [];
      if (existingFields.length === 0) return object;
      const existingNames = new Set(existingFields.map((field: any) => field.name));
      const missing = spec.fields.filter((field) => !existingNames.has(field.name));
      if (missing.length === 0) return object;
      if (!prisma.crmFieldDefinition?.create) return object;

      await prisma.$transaction(
        missing.map((field, index) =>
          prisma.crmFieldDefinition.create({
            data: {
              objectId: object.id,
              name: field.name,
              label: field.label,
              type: field.type,
              options: field.options,
              required: Boolean(field.required),
              position: existingFields.length + index,
            },
          }),
        ),
      );

      return {
        ...object,
        fields: [
          ...existingFields,
          ...missing.map((field, index) => ({ ...field, id: `${object.id}:${field.name}:${index}` })),
        ],
      };
    }),
  );

  return {
    objects: syncedObjects,
    created: created.length,
    reused: existing.length,
    idempotent: created.length === 0,
  };
}