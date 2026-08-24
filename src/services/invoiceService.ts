import { supabase } from '../lib/supabase';
import type { Invoice } from '../types';
import { fireAutomation } from './automationService';

export async function fetchInvoices(filters?: { status?: string; customerId?: string }): Promise<Invoice[]> {
  let query = supabase
    .from('invoices')
    .select('*, items:invoice_items(*)')
    .order('created_at', { ascending: false });
  if (filters?.status) query = query.eq('status', filters.status);
  if (filters?.customerId) query = query.eq('customer_id', filters.customerId);
  const { data, error } = await query;
  if (error) throw error;
  return (data || []) as Invoice[];
}

export async function fetchInvoiceById(id: string): Promise<Invoice | null> {
  const { data } = await supabase
    .from('invoices')
    .select('*, items:invoice_items(*)')
    .eq('id', id)
    .maybeSingle();
  return data as Invoice | null;
}

export async function recordPayment(
  invoiceId: string,
  amount: number,
  mode: string,
  date: string,
  notes?: string
): Promise<void> {
  const { data: invoice } = await supabase
    .from('invoices')
    .select('customer_id, customer_name, customer_phone, total_amount, paid_amount, outstanding_amount, sales_order_id, invoice_number')
    .eq('id', invoiceId)
    .maybeSingle();
  if (!invoice) throw new Error('Invoice not found');

  // Generate a unique payment number. The atomic RPC treats this number as
  // the retry/idempotency key.
  const seq = Math.floor(Math.random() * 900000) + 100000;
  const paymentNumber = `PAY-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${seq}`;

  const { data: paymentId, error } = await supabase.rpc('record_invoice_payment_atomic', {
    p_payment_number: paymentNumber,
    p_invoice_id: invoiceId,
    p_amount: amount,
    p_payment_mode: mode,
    p_payment_date: date,
    p_notes: notes ?? '',
  });
  if (error) throw error;

  // The RPC commits payment, invoice status, ledger and SO closure together.
  // Automation remains an external side effect and is intentionally best effort.
  await fireAutomation('payment_received', {
    entity_type: 'payment',
    entity_id: paymentId || undefined,
    entity_name: 'Payment for invoice',
    customer_name: invoice.customer_name ?? '',
    customer_phone: invoice.customer_phone ?? '',
    amount,
    invoice_number: invoice.invoice_number ?? '',
  });
}
