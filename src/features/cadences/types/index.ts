// Código de erro devolvido pelos editores de passos quando a mudança estrutural
// (inserir/remover/reordenar) atinge leads em andamento e precisa de confirmação
// explícita do gestor — ver save-timeline-steps.ts e save-auto-email-steps.ts.
export const ACTIVE_ENROLLMENTS_CODE = 'ACTIVE_ENROLLMENTS';

// Cadence status enum matching database
export type CadenceStatus = 'draft' | 'active' | 'paused' | 'archived';

// Cadence priority enum matching database
export type CadencePriority = 'high' | 'medium' | 'low';

// Cadence origin enum matching database
export type CadenceOrigin = 'inbound_active' | 'inbound_passive' | 'outbound';

// Cadence type enum matching database
export type CadenceType = 'standard' | 'auto_email';

// Enrollment status enum matching database
export type EnrollmentStatus = 'active' | 'paused' | 'completed' | 'replied' | 'bounced' | 'unsubscribed';

// Channel type enum matching database
export type ChannelType = 'email' | 'whatsapp' | 'phone' | 'linkedin' | 'research';

// Discriminador do passo de ligação (channel='phone'):
// null = PSTN/API4COM; 'whatsapp' = discador WhatsApp-nativo (Epic 7).
export type CallProvider = 'whatsapp';

// Reply type for auto email steps
export type ReplyType = 'new_conversation' | 'reply';

// Persisted custom activity-type variation shown in the cadence builder sidebar
export interface ActivityTypeVariationRow {
  id: string;
  org_id: string;
  channel: ChannelType;
  label: string;
  // Discriminador do discador para variações de ligação (channel='phone'):
  // 'whatsapp' = Ligação via WhatsApp; null = ligação comum (PSTN/API4COM).
  call_provider: CallProvider | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

// Interaction type enum matching database
export type InteractionType =
  | 'sent'
  | 'delivered'
  | 'opened'
  | 'clicked'
  | 'replied'
  | 'bounced'
  | 'failed'
  | 'meeting_scheduled';

// Cadence row matching database table
export interface CadenceRow {
  id: string;
  org_id: string;
  name: string;
  description: string | null;
  status: CadenceStatus;
  priority: CadencePriority;
  origin: CadenceOrigin;
  type: CadenceType;
  total_steps: number;
  auto_loss_after_days: number | null;
  auto_loss_reason_id: string | null;
  /** SDR (não manager) pode mover leads para esta cadência via "Trocar cadência". */
  sdr_switch_allowed: boolean;
  /** Ausente até a migration do modo teste ser aplicada. */
  test_mode?: boolean;
  created_by: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

// Cadence step row matching database table
export interface CadenceStepRow {
  id: string;
  cadence_id: string;
  step_order: number;
  channel: ChannelType;
  template_id: string | null;
  delay_days: number;
  delay_hours: number;
  ai_personalization: boolean;
  activity_name: string | null;
  instructions: string | null;
  call_provider: CallProvider | null;
  /** WhatsApp automático: o passo sai sozinho pela fila do número do SDR (whatsapp_send_queue). */
  auto_send?: boolean;
  reply_type: ReplyType;
  template_id_b: string | null;
  ab_enabled: boolean;
  ab_distribution: number;
  ab_winner_variant: 'A' | 'B' | null;
  ab_winner_at: string | null;
  ab_enabled_at: string | null;
  created_at: string;
}

// Cadence enrollment row matching database table
export interface CadenceEnrollmentRow {
  id: string;
  cadence_id: string;
  lead_id: string;
  current_step: number;
  status: EnrollmentStatus;
  next_step_due: string | null;
  /** Adiamentos ("Adiar p/ amanhã") no passo atual. Zerado ao avançar. */
  snooze_count: number;
  enrolled_by: string | null;
  enrolled_at: string;
  completed_at: string | null;
  updated_at: string;
}

// Message template row matching database table
export interface MessageTemplateRow {
  id: string;
  org_id: string;
  name: string;
  channel: ChannelType;
  subject: string | null;
  body: string;
  variables_used: string[];
  is_system: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

// Interaction row matching database table
export interface InteractionRow {
  id: string;
  org_id: string;
  lead_id: string;
  cadence_id: string | null;
  step_id: string | null;
  channel: ChannelType;
  type: InteractionType;
  message_content: string | null;
  external_id: string | null;
  metadata: Record<string, unknown> | null;
  ai_generated: boolean;
  original_template_id: string | null;
  performed_by: string | null;
  created_at: string;
}

// Insert types (without auto-generated fields)
export interface CadenceInsert {
  org_id: string;
  name: string;
  description?: string | null;
  status?: CadenceStatus;
  priority?: CadencePriority;
  origin?: CadenceOrigin;
  type?: CadenceType;
  total_steps?: number;
  auto_loss_after_days?: number | null;
  auto_loss_reason_id?: string | null;
  sdr_switch_allowed?: boolean;
  created_by?: string | null;
}

export interface CadenceStepInsert {
  cadence_id: string;
  step_order: number;
  channel: ChannelType;
  template_id?: string | null;
  delay_days?: number;
  delay_hours?: number;
  ai_personalization?: boolean;
  activity_name?: string | null;
  instructions?: string | null;
  call_provider?: CallProvider | null;
  reply_type?: ReplyType;
  auto_send?: boolean;
}

export interface CadenceEnrollmentInsert {
  cadence_id: string;
  lead_id: string;
  current_step?: number;
  status?: EnrollmentStatus;
  enrolled_by?: string | null;
}

export interface MessageTemplateInsert {
  org_id: string;
  name: string;
  channel: ChannelType;
  subject?: string | null;
  body: string;
  variables_used?: string[];
  is_system?: boolean;
  created_by?: string | null;
}

export interface InteractionInsert {
  org_id: string;
  lead_id: string;
  cadence_id?: string | null;
  step_id?: string | null;
  channel: ChannelType;
  type: InteractionType;
  message_content?: string | null;
  external_id?: string | null;
  metadata?: Record<string, unknown> | null;
  ai_generated?: boolean;
  original_template_id?: string | null;
}
