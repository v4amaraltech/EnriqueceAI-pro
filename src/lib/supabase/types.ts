export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: '13.0.4';
  };
  public: {
    Tables: {
      _bkp_agro_limbo_lost_20261012: {
        Row: {
          backed_up_at: string | null;
          cadence_id: string | null;
          enrollment_id: string | null;
          lead_id: string | null;
          old_completed_at: string | null;
          old_enr_status: Database['public']['Enums']['enrollment_status'] | null;
          old_lead_status: Database['public']['Enums']['lead_status'] | null;
          old_loss_notes: string | null;
          old_loss_reason_id: string | null;
          org_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          backed_up_at?: string | null;
          cadence_id?: string | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          old_completed_at?: string | null;
          old_enr_status?: Database['public']['Enums']['enrollment_status'] | null;
          old_lead_status?: Database['public']['Enums']['lead_status'] | null;
          old_loss_notes?: string | null;
          old_loss_reason_id?: string | null;
          org_id?: string | null;
        };
        Update: {
          backed_up_at?: string | null;
          cadence_id?: string | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          old_completed_at?: string | null;
          old_enr_status?: Database['public']['Enums']['enrollment_status'] | null;
          old_lead_status?: Database['public']['Enums']['lead_status'] | null;
          old_loss_notes?: string | null;
          old_loss_reason_id?: string | null;
          org_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_auto_email_orphan_templates_20261013: {
        Row: {
          body: string | null;
          channel: Database['public']['Enums']['channel_type'] | null;
          created_at: string | null;
          created_by: string | null;
          id: string | null;
          is_system: boolean | null;
          name: string | null;
          org_id: string | null;
          subject: string | null;
          updated_at: string | null;
          variables_used: string[] | null;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          created_at?: string | null;
          created_by?: string | null;
          id?: string | null;
          is_system?: boolean | null;
          name?: string | null;
          org_id?: string | null;
          subject?: string | null;
          updated_at?: string | null;
          variables_used?: string[] | null;
        };
        Update: {
          body?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          created_at?: string | null;
          created_by?: string | null;
          id?: string | null;
          is_system?: boolean | null;
          name?: string | null;
          org_id?: string | null;
          subject?: string | null;
          updated_at?: string | null;
          variables_used?: string[] | null;
        };
        Relationships: [];
      };
      _bkp_bdr_arroz_assign_20260922: {
        Row: {
          assigned_to: string | null;
          backed_up_at: string | null;
          lead_id: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          backed_up_at?: string | null;
          lead_id?: string | null;
          updated_at?: string | null;
        };
        Update: {
          assigned_to?: string | null;
          backed_up_at?: string | null;
          lead_id?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_bdr_ia_archive_20261115_cadences: {
        Row: {
          auto_loss_after_days: number | null;
          auto_loss_reason_id: string | null;
          created_at: string | null;
          created_by: string | null;
          deleted_at: string | null;
          description: string | null;
          executor: string | null;
          id: string | null;
          name: string | null;
          org_id: string | null;
          origin: string | null;
          priority: string | null;
          sdr_switch_allowed: boolean | null;
          status: Database['public']['Enums']['cadence_status'] | null;
          total_steps: number | null;
          type: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          auto_loss_after_days?: number | null;
          auto_loss_reason_id?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          executor?: string | null;
          id?: string | null;
          name?: string | null;
          org_id?: string | null;
          origin?: string | null;
          priority?: string | null;
          sdr_switch_allowed?: boolean | null;
          status?: Database['public']['Enums']['cadence_status'] | null;
          total_steps?: number | null;
          type?: string | null;
          updated_at?: string | null;
        };
        Update: {
          auto_loss_after_days?: number | null;
          auto_loss_reason_id?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          executor?: string | null;
          id?: string | null;
          name?: string | null;
          org_id?: string | null;
          origin?: string | null;
          priority?: string | null;
          sdr_switch_allowed?: boolean | null;
          status?: Database['public']['Enums']['cadence_status'] | null;
          total_steps?: number | null;
          type?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_bdr_ia_archive_20261115_enrollments: {
        Row: {
          cadence_id: string | null;
          completed_at: string | null;
          current_step: number | null;
          enrolled_at: string | null;
          enrolled_by: string | null;
          execution_id: string | null;
          id: string | null;
          lead_id: string | null;
          lease_owner: string | null;
          lease_until: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          next_step_due: string | null;
          org_id: string | null;
          pending_assigned_to: string | null;
          scheduled_start_at: string | null;
          snooze_count: number | null;
          status: Database['public']['Enums']['enrollment_status'] | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Update: {
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_bdr_ia_archive_20261115_links: {
        Row: {
          created_at: string | null;
          email_cadence_id: string | null;
          janela_abertura_dias: number | null;
          org_id: string | null;
          phone_cadence_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          email_cadence_id?: string | null;
          janela_abertura_dias?: number | null;
          org_id?: string | null;
          phone_cadence_id?: string | null;
        };
        Update: {
          created_at?: string | null;
          email_cadence_id?: string | null;
          janela_abertura_dias?: number | null;
          org_id?: string | null;
          phone_cadence_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_bdr_ia_reassign_20261115_activities: {
        Row: {
          activity_id: string | null;
          lead_id: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          activity_id?: string | null;
          lead_id?: string | null;
          user_id?: string | null;
        };
        Update: {
          activity_id?: string | null;
          lead_id?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_bdr_ia_reassign_20261115_leads: {
        Row: {
          assigned_to: string | null;
          lead_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          lead_id?: string | null;
        };
        Update: {
          assigned_to?: string | null;
          lead_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_bomdemais_meeting_date_20261001: {
        Row: {
          id: string | null;
          kind: string | null;
          row_data: Json | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          kind?: string | null;
          row_data?: Json | null;
        };
        Update: {
          id?: string | null;
          kind?: string | null;
          row_data?: Json | null;
        };
        Relationships: [];
      };
      _bkp_bounce_paused_resume_20261012: {
        Row: {
          backed_up_at: string | null;
          cadence_id: string | null;
          current_step: number | null;
          id: string | null;
          lead_id: string | null;
          next_step_due: string | null;
          status: Database['public']['Enums']['enrollment_status'] | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          backed_up_at?: string | null;
          cadence_id?: string | null;
          current_step?: number | null;
          id?: string | null;
          lead_id?: string | null;
          next_step_due?: string | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Update: {
          backed_up_at?: string | null;
          cadence_id?: string | null;
          current_step?: number | null;
          id?: string | null;
          lead_id?: string | null;
          next_step_due?: string | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_cadence_enrolled_backfill_20260909: {
        Row: {
          created_at_backfilled: string | null;
          enrollment_id: string | null;
          inserted_at: string;
          interaction_id: string;
          lead_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at_backfilled?: string | null;
          enrollment_id?: string | null;
          inserted_at?: string;
          interaction_id: string;
          lead_id?: string | null;
        };
        Update: {
          created_at_backfilled?: string | null;
          enrollment_id?: string | null;
          inserted_at?: string;
          interaction_id?: string;
          lead_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_calls_transcription_mirror_20261123: {
        Row: {
          id: string | null;
          transcription: string | null;
          transcription_error: string | null;
          transcription_status: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          updated_at?: string | null;
        };
        Update: {
          id?: string | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_cockpit_flags_20270102: {
        Row: {
          allow_org_ids: string[] | null;
          allow_user_ids: string[] | null;
          backed_up_at: string | null;
          enabled: boolean | null;
          key: string | null;
          note: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          allow_org_ids?: string[] | null;
          allow_user_ids?: string[] | null;
          backed_up_at?: string | null;
          enabled?: boolean | null;
          key?: string | null;
          note?: string | null;
          updated_at?: string | null;
        };
        Update: {
          allow_org_ids?: string[] | null;
          allow_user_ids?: string[] | null;
          backed_up_at?: string | null;
          enabled?: boolean | null;
          key?: string | null;
          note?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_cockpit_functions_20270102: {
        Row: {
          backed_up_at: string | null;
          definition: string | null;
          function_name: unknown;
          identity_args: string | null;
        };
        ComputedFields: never;
        Insert: {
          backed_up_at?: string | null;
          definition?: string | null;
          function_name?: unknown;
          identity_args?: string | null;
        };
        Update: {
          backed_up_at?: string | null;
          definition?: string | null;
          function_name?: unknown;
          identity_args?: string | null;
        };
        Relationships: [];
      };
      _bkp_executed_step_recovery_20261006: {
        Row: {
          cadence_id: string | null;
          completed_at: string | null;
          current_step: number | null;
          enrolled_at: string | null;
          enrolled_by: string | null;
          execution_id: string | null;
          id: string | null;
          lead_id: string | null;
          lease_owner: string | null;
          lease_until: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          next_step_due: string | null;
          org_id: string | null;
          pending_assigned_to: string | null;
          scheduled_start_at: string | null;
          snooze_count: number | null;
          status: Database['public']['Enums']['enrollment_status'] | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Update: {
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_fn_get_sdr_leads_abertos_pre_reopen_20260918: {
        Row: {
          created_at: string | null;
          definition_before: string | null;
          expires_at: string | null;
          fn: string | null;
          nota: string | null;
          output_ago_2026_before: Json | null;
          output_set_2026_before: Json | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          definition_before?: string | null;
          expires_at?: string | null;
          fn?: string | null;
          nota?: string | null;
          output_ago_2026_before?: Json | null;
          output_set_2026_before?: Json | null;
        };
        Update: {
          created_at?: string | null;
          definition_before?: string | null;
          expires_at?: string | null;
          fn?: string | null;
          nota?: string | null;
          output_ago_2026_before?: Json | null;
          output_set_2026_before?: Json | null;
        };
        Relationships: [];
      };
      _bkp_foodbase_meeting_date_20260917: {
        Row: {
          id: string | null;
          kind: string | null;
          row_data: Json | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string | null;
          kind?: string | null;
          row_data?: Json | null;
        };
        Update: {
          id?: string | null;
          kind?: string | null;
          row_data?: Json | null;
        };
        Relationships: [];
      };
      _bkp_inbound_recovery_recreate_20260918: {
        Row: {
          applied: boolean | null;
          dono_atual: string | null;
          lead_id: string | null;
          loss_reason_id: string | null;
          lost_at: string | null;
          org_id: string | null;
          planned_at: string | null;
          reason_name: string | null;
          rn: number | null;
          scheduled_start_at: string | null;
          sdr_id: string | null;
          sdr_nome: string | null;
        };
        ComputedFields: never;
        Insert: {
          applied?: boolean | null;
          dono_atual?: string | null;
          lead_id?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          org_id?: string | null;
          planned_at?: string | null;
          reason_name?: string | null;
          rn?: number | null;
          scheduled_start_at?: string | null;
          sdr_id?: string | null;
          sdr_nome?: string | null;
        };
        Update: {
          applied?: boolean | null;
          dono_atual?: string | null;
          lead_id?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          org_id?: string | null;
          planned_at?: string | null;
          reason_name?: string | null;
          rn?: number | null;
          scheduled_start_at?: string | null;
          sdr_id?: string | null;
          sdr_nome?: string | null;
        };
        Relationships: [];
      };
      _bkp_inbound_recovery_retro_20260831: {
        Row: {
          applied: boolean | null;
          backed_up_at: string | null;
          lead_id: string | null;
          loss_reason_id: string | null;
          lost_at: string | null;
          new_assigned_to: string | null;
          prev_assigned_to: string | null;
          reason_name: string | null;
          rn: number | null;
          scheduled_start_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          applied?: boolean | null;
          backed_up_at?: string | null;
          lead_id?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          new_assigned_to?: string | null;
          prev_assigned_to?: string | null;
          reason_name?: string | null;
          rn?: number | null;
          scheduled_start_at?: string | null;
        };
        Update: {
          applied?: boolean | null;
          backed_up_at?: string | null;
          lead_id?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          new_assigned_to?: string | null;
          prev_assigned_to?: string | null;
          reason_name?: string | null;
          rn?: number | null;
          scheduled_start_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_ismael_redistrib_20260910: {
        Row: {
          engagement_score: number | null;
          lead_id: string | null;
          moved_at: string | null;
          new_assigned_to: string | null;
          new_nome: string | null;
          old_assigned_to: string | null;
          old_status: Database['public']['Enums']['lead_status'] | null;
          org_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          engagement_score?: number | null;
          lead_id?: string | null;
          moved_at?: string | null;
          new_assigned_to?: string | null;
          new_nome?: string | null;
          old_assigned_to?: string | null;
          old_status?: Database['public']['Enums']['lead_status'] | null;
          org_id?: string | null;
        };
        Update: {
          engagement_score?: number | null;
          lead_id?: string | null;
          moved_at?: string | null;
          new_assigned_to?: string | null;
          new_nome?: string | null;
          old_assigned_to?: string | null;
          old_status?: Database['public']['Enums']['lead_status'] | null;
          org_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_julio_calls_reconcile_20260910: {
        Row: {
          answered_at: string | null;
          connected: boolean | null;
          contact_id: string | null;
          cost: number | null;
          created_at: string | null;
          destination: string | null;
          duration_seconds: number | null;
          hangup_cause: string | null;
          id: string | null;
          is_important: boolean | null;
          lead_id: string | null;
          metadata: Json | null;
          notes: string | null;
          org_id: string | null;
          origin: string | null;
          recording_storage_path: string | null;
          recording_url: string | null;
          sdr_disposition: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome: Database['public']['Enums']['call_status'] | null;
          started_at: string | null;
          status: Database['public']['Enums']['call_status'] | null;
          transcription: string | null;
          transcription_error: string | null;
          transcription_status: string | null;
          type: Database['public']['Enums']['call_type'] | null;
          updated_at: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          connected?: boolean | null;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string | null;
          destination?: string | null;
          duration_seconds?: number | null;
          hangup_cause?: string | null;
          id?: string | null;
          is_important?: boolean | null;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string | null;
          origin?: string | null;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['call_status'] | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          answered_at?: string | null;
          connected?: boolean | null;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string | null;
          destination?: string | null;
          duration_seconds?: number | null;
          hangup_cause?: string | null;
          id?: string | null;
          is_important?: boolean | null;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string | null;
          origin?: string | null;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['call_status'] | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_leads_opened_pre_reopen_20260918: {
        Row: {
          capturado_em: string | null;
          cnt: number | null;
          mes: string | null;
          performer_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          capturado_em?: string | null;
          cnt?: number | null;
          mes?: string | null;
          performer_id?: string | null;
        };
        Update: {
          capturado_em?: string | null;
          cnt?: number | null;
          mes?: string | null;
          performer_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_limbo_recovery_matheus_20261022: {
        Row: {
          backed_up_at: string | null;
          cadence_id: string | null;
          completed_at: string | null;
          enr_loss_reason_id: string | null;
          enr_status: Database['public']['Enums']['enrollment_status'] | null;
          enrollment_id: string | null;
          lead_id: string | null;
          lead_status: Database['public']['Enums']['lead_status'] | null;
          loss_reason_id: string | null;
          lost_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          backed_up_at?: string | null;
          cadence_id?: string | null;
          completed_at?: string | null;
          enr_loss_reason_id?: string | null;
          enr_status?: Database['public']['Enums']['enrollment_status'] | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          lead_status?: Database['public']['Enums']['lead_status'] | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
        };
        Update: {
          backed_up_at?: string | null;
          cadence_id?: string | null;
          completed_at?: string | null;
          enr_loss_reason_id?: string | null;
          enr_status?: Database['public']['Enums']['enrollment_status'] | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          lead_status?: Database['public']['Enums']['lead_status'] | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_next_step_due_9h_20260905: {
        Row: {
          applied_at: string | null;
          cadence_id: string | null;
          current_step: number | null;
          enrollment_id: string | null;
          lead_id: string | null;
          new_next_step_due: string | null;
          old_next_step_due: string | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          cadence_id?: string | null;
          current_step?: number | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          new_next_step_due?: string | null;
          old_next_step_due?: string | null;
        };
        Update: {
          applied_at?: string | null;
          cadence_id?: string | null;
          current_step?: number | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          new_next_step_due?: string | null;
          old_next_step_due?: string | null;
        };
        Relationships: [];
      };
      _bkp_pd_dup_calls_20261022: {
        Row: {
          answered_at: string | null;
          connected: boolean | null;
          contact_id: string | null;
          cost: number | null;
          created_at: string | null;
          destination: string | null;
          duration_seconds: number | null;
          hangup_cause: string | null;
          id: string | null;
          is_important: boolean | null;
          lead_id: string | null;
          metadata: Json | null;
          notes: string | null;
          org_id: string | null;
          origin: string | null;
          recording_storage_path: string | null;
          recording_url: string | null;
          sdr_disposition: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome: Database['public']['Enums']['call_status'] | null;
          started_at: string | null;
          status: Database['public']['Enums']['call_status'] | null;
          transcription: string | null;
          transcription_error: string | null;
          transcription_status: string | null;
          type: Database['public']['Enums']['call_type'] | null;
          updated_at: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          connected?: boolean | null;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string | null;
          destination?: string | null;
          duration_seconds?: number | null;
          hangup_cause?: string | null;
          id?: string | null;
          is_important?: boolean | null;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string | null;
          origin?: string | null;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['call_status'] | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          answered_at?: string | null;
          connected?: boolean | null;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string | null;
          destination?: string | null;
          duration_seconds?: number | null;
          hangup_cause?: string | null;
          id?: string | null;
          is_important?: boolean | null;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string | null;
          origin?: string | null;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['call_status'] | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_pd_dup_interactions_20261022: {
        Row: {
          ai_generated: boolean | null;
          cadence_id: string | null;
          channel: Database['public']['Enums']['channel_type'] | null;
          contact_id: string | null;
          created_at: string | null;
          external_id: string | null;
          id: string | null;
          lead_id: string | null;
          message_content: string | null;
          metadata: Json | null;
          org_id: string | null;
          original_template_id: string | null;
          performed_by: string | null;
          step_id: string | null;
          type: Database['public']['Enums']['interaction_type'] | null;
        };
        ComputedFields: never;
        Insert: {
          ai_generated?: boolean | null;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          contact_id?: string | null;
          created_at?: string | null;
          external_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string | null;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'] | null;
        };
        Update: {
          ai_generated?: boolean | null;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          contact_id?: string | null;
          created_at?: string | null;
          external_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string | null;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'] | null;
        };
        Relationships: [];
      };
      _bkp_pd_real_calls_20261022: {
        Row: {
          answered_at: string | null;
          connected: boolean | null;
          contact_id: string | null;
          cost: number | null;
          created_at: string | null;
          destination: string | null;
          duration_seconds: number | null;
          hangup_cause: string | null;
          id: string | null;
          is_important: boolean | null;
          lead_id: string | null;
          metadata: Json | null;
          notes: string | null;
          org_id: string | null;
          origin: string | null;
          recording_storage_path: string | null;
          recording_url: string | null;
          sdr_disposition: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome: Database['public']['Enums']['call_status'] | null;
          started_at: string | null;
          status: Database['public']['Enums']['call_status'] | null;
          transcription: string | null;
          transcription_error: string | null;
          transcription_status: string | null;
          type: Database['public']['Enums']['call_type'] | null;
          updated_at: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          connected?: boolean | null;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string | null;
          destination?: string | null;
          duration_seconds?: number | null;
          hangup_cause?: string | null;
          id?: string | null;
          is_important?: boolean | null;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string | null;
          origin?: string | null;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['call_status'] | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          answered_at?: string | null;
          connected?: boolean | null;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string | null;
          destination?: string | null;
          duration_seconds?: number | null;
          hangup_cause?: string | null;
          id?: string | null;
          is_important?: boolean | null;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string | null;
          origin?: string | null;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string | null;
          status?: Database['public']['Enums']['call_status'] | null;
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_pd_real_interactions_20261022: {
        Row: {
          ai_generated: boolean | null;
          cadence_id: string | null;
          channel: Database['public']['Enums']['channel_type'] | null;
          contact_id: string | null;
          created_at: string | null;
          external_id: string | null;
          id: string | null;
          lead_id: string | null;
          message_content: string | null;
          metadata: Json | null;
          org_id: string | null;
          original_template_id: string | null;
          performed_by: string | null;
          step_id: string | null;
          type: Database['public']['Enums']['interaction_type'] | null;
        };
        ComputedFields: never;
        Insert: {
          ai_generated?: boolean | null;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          contact_id?: string | null;
          created_at?: string | null;
          external_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string | null;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'] | null;
        };
        Update: {
          ai_generated?: boolean | null;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          contact_id?: string | null;
          created_at?: string | null;
          external_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string | null;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'] | null;
        };
        Relationships: [];
      };
      _bkp_pensenova_meeting_starts_20260909: {
        Row: {
          ai_generated: boolean | null;
          backup_em: string | null;
          cadence_id: string | null;
          channel: Database['public']['Enums']['channel_type'] | null;
          contact_id: string | null;
          created_at: string | null;
          external_id: string | null;
          id: string | null;
          lead_id: string | null;
          lead_meeting_held_at_antes: string | null;
          lead_meeting_starts_at_antes: string | null;
          message_content: string | null;
          metadata: Json | null;
          org_id: string | null;
          original_template_id: string | null;
          performed_by: string | null;
          step_id: string | null;
          type: Database['public']['Enums']['interaction_type'] | null;
        };
        ComputedFields: never;
        Insert: {
          ai_generated?: boolean | null;
          backup_em?: string | null;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          contact_id?: string | null;
          created_at?: string | null;
          external_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lead_meeting_held_at_antes?: string | null;
          lead_meeting_starts_at_antes?: string | null;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string | null;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'] | null;
        };
        Update: {
          ai_generated?: boolean | null;
          backup_em?: string | null;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          contact_id?: string | null;
          created_at?: string | null;
          external_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lead_meeting_held_at_antes?: string | null;
          lead_meeting_starts_at_antes?: string | null;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string | null;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'] | null;
        };
        Relationships: [];
      };
      _bkp_recovery_assign_matheus_20260921: {
        Row: {
          assigned_to: string | null;
          bkp_at: string | null;
          lead_id: string | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          bkp_at?: string | null;
          lead_id?: string | null;
          updated_at?: string | null;
        };
        Update: {
          assigned_to?: string | null;
          bkp_at?: string | null;
          lead_id?: string | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_recovery_realign_20260904: {
        Row: {
          applied_at: string | null;
          enrollment_id: string | null;
          kind: string | null;
          lead_id: string | null;
          new_current_step: number | null;
          old_current_step: number | null;
          old_next_step_due: string | null;
          status: Database['public']['Enums']['enrollment_status'] | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          enrollment_id?: string | null;
          kind?: string | null;
          lead_id?: string | null;
          new_current_step?: number | null;
          old_current_step?: number | null;
          old_next_step_due?: string | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
        };
        Update: {
          applied_at?: string | null;
          enrollment_id?: string | null;
          kind?: string | null;
          lead_id?: string | null;
          new_current_step?: number | null;
          old_current_step?: number | null;
          old_next_step_due?: string | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
        };
        Relationships: [];
      };
      _bkp_recovery_relink_enr_20260903: {
        Row: {
          applied_at: string | null;
          assigned_to: string | null;
          cs_remapped: boolean | null;
          enrollment_id: string;
          lead_id: string | null;
          new_current_step: number | null;
          next_step_due: string | null;
          old_current_step: number | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          assigned_to?: string | null;
          cs_remapped?: boolean | null;
          enrollment_id: string;
          lead_id?: string | null;
          new_current_step?: number | null;
          next_step_due?: string | null;
          old_current_step?: number | null;
        };
        Update: {
          applied_at?: string | null;
          assigned_to?: string | null;
          cs_remapped?: boolean | null;
          enrollment_id?: string;
          lead_id?: string | null;
          new_current_step?: number | null;
          next_step_due?: string | null;
          old_current_step?: number | null;
        };
        Relationships: [];
      };
      _bkp_recovery_relink_ix_20260903: {
        Row: {
          applied_at: string | null;
          enrollment_id: string | null;
          interaction_id: string;
          kind: string | null;
          new_step_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          enrollment_id?: string | null;
          interaction_id: string;
          kind?: string | null;
          new_step_id?: string | null;
        };
        Update: {
          applied_at?: string | null;
          enrollment_id?: string | null;
          interaction_id?: string;
          kind?: string | null;
          new_step_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_recovery_resume_guilherme_20260904: {
        Row: {
          applied_at: string | null;
          enrollment_id: string | null;
          kind: string | null;
          lead_id: string | null;
          new_current_step: number | null;
          old_current_step: number | null;
          old_next_step_due: string | null;
          old_status: Database['public']['Enums']['enrollment_status'] | null;
          old_updated_at: string | null;
          wa_invalido: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          enrollment_id?: string | null;
          kind?: string | null;
          lead_id?: string | null;
          new_current_step?: number | null;
          old_current_step?: number | null;
          old_next_step_due?: string | null;
          old_status?: Database['public']['Enums']['enrollment_status'] | null;
          old_updated_at?: string | null;
          wa_invalido?: boolean | null;
        };
        Update: {
          applied_at?: string | null;
          enrollment_id?: string | null;
          kind?: string | null;
          lead_id?: string | null;
          new_current_step?: number | null;
          old_current_step?: number | null;
          old_next_step_due?: string | null;
          old_status?: Database['public']['Enums']['enrollment_status'] | null;
          old_updated_at?: string | null;
          wa_invalido?: boolean | null;
        };
        Relationships: [];
      };
      _bkp_recovery_spread_guilherme_20260904: {
        Row: {
          applied_at: string | null;
          current_step: number | null;
          enrollment_id: string | null;
          lead_id: string | null;
          new_next_step_due: string | null;
          old_next_step_due: string | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          current_step?: number | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          new_next_step_due?: string | null;
          old_next_step_due?: string | null;
        };
        Update: {
          applied_at?: string | null;
          current_step?: number | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          new_next_step_due?: string | null;
          old_next_step_due?: string | null;
        };
        Relationships: [];
      };
      _bkp_recovery_spread2_guilherme_20260904: {
        Row: {
          applied_at: string | null;
          current_step: number | null;
          enrollment_id: string | null;
          lead_id: string | null;
          new_next_step_due: string | null;
          old_next_step_due: string | null;
        };
        ComputedFields: never;
        Insert: {
          applied_at?: string | null;
          current_step?: number | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          new_next_step_due?: string | null;
          old_next_step_due?: string | null;
        };
        Update: {
          applied_at?: string | null;
          current_step?: number | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          new_next_step_due?: string | null;
          old_next_step_due?: string | null;
        };
        Relationships: [];
      };
      _bkp_recuperacao_piloto_20261115_lote: {
        Row: {
          dono_antes: string | null;
          lead_id: string | null;
          novo_dono: string | null;
          novo_dono_nome: string | null;
          org_id: string | null;
          r: number | null;
          status_antes: string | null;
          status_depois: string | null;
        };
        ComputedFields: never;
        Insert: {
          dono_antes?: string | null;
          lead_id?: string | null;
          novo_dono?: string | null;
          novo_dono_nome?: string | null;
          org_id?: string | null;
          r?: number | null;
          status_antes?: string | null;
          status_depois?: string | null;
        };
        Update: {
          dono_antes?: string | null;
          lead_id?: string | null;
          novo_dono?: string | null;
          novo_dono_nome?: string | null;
          org_id?: string | null;
          r?: number | null;
          status_antes?: string | null;
          status_depois?: string | null;
        };
        Relationships: [];
      };
      _bkp_recuperacao_piloto_20261115_removidos: {
        Row: {
          cadence_id: string | null;
          current_step: number | null;
          dono_antes: string | null;
          enrolled_at: string | null;
          enrolled_by: string | null;
          enrollment_id: string | null;
          lead_id: string | null;
          novo_dono: string | null;
          novo_dono_nome: string | null;
          org_id: string | null;
          r: number | null;
          status_antes: string | null;
          status_depois: string | null;
        };
        ComputedFields: never;
        Insert: {
          cadence_id?: string | null;
          current_step?: number | null;
          dono_antes?: string | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          novo_dono?: string | null;
          novo_dono_nome?: string | null;
          org_id?: string | null;
          r?: number | null;
          status_antes?: string | null;
          status_depois?: string | null;
        };
        Update: {
          cadence_id?: string | null;
          current_step?: number | null;
          dono_antes?: string | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          enrollment_id?: string | null;
          lead_id?: string | null;
          novo_dono?: string | null;
          novo_dono_nome?: string | null;
          org_id?: string | null;
          r?: number | null;
          status_antes?: string | null;
          status_depois?: string | null;
        };
        Relationships: [];
      };
      _bkp_recuperacao_piloto_20261115_reposicao: {
        Row: {
          dono: string | null;
          lead_id: string | null;
          org_id: string | null;
          r: number | null;
          status_antes: string | null;
          status_depois: string | null;
        };
        ComputedFields: never;
        Insert: {
          dono?: string | null;
          lead_id?: string | null;
          org_id?: string | null;
          r?: number | null;
          status_antes?: string | null;
          status_depois?: string | null;
        };
        Update: {
          dono?: string | null;
          lead_id?: string | null;
          org_id?: string | null;
          r?: number | null;
          status_antes?: string | null;
          status_depois?: string | null;
        };
        Relationships: [];
      };
      _bkp_redistrib_leadbroker_20261116_activities: {
        Row: {
          call_provider: string | null;
          channel: Database['public']['Enums']['channel_type'] | null;
          completed_at: string | null;
          created_at: string | null;
          id: string | null;
          kind: string | null;
          lead_id: string | null;
          notes: string | null;
          org_id: string | null;
          overdue_reminder_sent_at: string | null;
          reminder_sent_at: string | null;
          scheduled_at: string | null;
          status: string | null;
          updated_at: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          call_provider?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          completed_at?: string | null;
          created_at?: string | null;
          id?: string | null;
          kind?: string | null;
          lead_id?: string | null;
          notes?: string | null;
          org_id?: string | null;
          overdue_reminder_sent_at?: string | null;
          reminder_sent_at?: string | null;
          scheduled_at?: string | null;
          status?: string | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          call_provider?: string | null;
          channel?: Database['public']['Enums']['channel_type'] | null;
          completed_at?: string | null;
          created_at?: string | null;
          id?: string | null;
          kind?: string | null;
          lead_id?: string | null;
          notes?: string | null;
          org_id?: string | null;
          overdue_reminder_sent_at?: string | null;
          reminder_sent_at?: string | null;
          scheduled_at?: string | null;
          status?: string | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      _bkp_redistrib_leadbroker_20261116_enrollments: {
        Row: {
          cadence_id: string | null;
          completed_at: string | null;
          current_step: number | null;
          enrolled_at: string | null;
          enrolled_by: string | null;
          execution_id: string | null;
          id: string | null;
          lead_id: string | null;
          lease_owner: string | null;
          lease_until: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          next_step_due: string | null;
          org_id: string | null;
          pending_assigned_to: string | null;
          scheduled_start_at: string | null;
          snooze_count: number | null;
          status: Database['public']['Enums']['enrollment_status'] | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Update: {
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string | null;
          lead_id?: string | null;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_redistrib_leadbroker_20261116_leads: {
        Row: {
          assigned_to: string | null;
          bkp_at: string | null;
          contacted_at: string | null;
          created_at: string | null;
          first_name: string | null;
          is_inbound: boolean | null;
          last_name: string | null;
          lead_id: string | null;
          lead_source: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          lost_at: string | null;
          meeting_held_at: string | null;
          meeting_scheduled_at: string | null;
          nome_fantasia: string | null;
          org_id: string | null;
          qualified_at: string | null;
          razao_social: string | null;
          status: Database['public']['Enums']['lead_status'] | null;
          updated_at: string | null;
          whatsapp_invalid_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          bkp_at?: string | null;
          contacted_at?: string | null;
          created_at?: string | null;
          first_name?: string | null;
          is_inbound?: boolean | null;
          last_name?: string | null;
          lead_id?: string | null;
          lead_source?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          meeting_held_at?: string | null;
          meeting_scheduled_at?: string | null;
          nome_fantasia?: string | null;
          org_id?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          status?: Database['public']['Enums']['lead_status'] | null;
          updated_at?: string | null;
          whatsapp_invalid_at?: string | null;
        };
        Update: {
          assigned_to?: string | null;
          bkp_at?: string | null;
          contacted_at?: string | null;
          created_at?: string | null;
          first_name?: string | null;
          is_inbound?: boolean | null;
          last_name?: string | null;
          lead_id?: string | null;
          lead_source?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          meeting_held_at?: string | null;
          meeting_scheduled_at?: string | null;
          nome_fantasia?: string | null;
          org_id?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          status?: Database['public']['Enums']['lead_status'] | null;
          updated_at?: string | null;
          whatsapp_invalid_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_redistrib_leadbroker_20261116_novos_enrollments: {
        Row: {
          enrollment_id: string;
          lead_id: string;
          novo_dono: string;
          onda: number;
          scheduled_start_at: string;
        };
        ComputedFields: never;
        Insert: {
          enrollment_id: string;
          lead_id: string;
          novo_dono: string;
          onda: number;
          scheduled_start_at: string;
        };
        Update: {
          enrollment_id?: string;
          lead_id?: string;
          novo_dono?: string;
          onda?: number;
          scheduled_start_at?: string;
        };
        Relationships: [];
      };
      _bkp_redistribuicao_20261222: {
        Row: {
          dono_antigo: string | null;
          dono_novo: string | null;
          id: string | null;
          tipo: string | null;
        };
        ComputedFields: never;
        Insert: {
          dono_antigo?: string | null;
          dono_novo?: string | null;
          id?: string | null;
          tipo?: string | null;
        };
        Update: {
          dono_antigo?: string | null;
          dono_novo?: string | null;
          id?: string | null;
          tipo?: string | null;
        };
        Relationships: [];
      };
      _bkp_revert_recovery_30d_20260901: {
        Row: {
          assigned_no_momento_do_revert: string | null;
          backed_up_at: string | null;
          enrolled_at: string | null;
          enrollment_id: string | null;
          enrollment_status: Database['public']['Enums']['enrollment_status'] | null;
          lead_id: string | null;
          lost_at: string | null;
          motivo: string | null;
          new_assigned_to: string | null;
          prev_assigned_to: string | null;
          scheduled_start_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_no_momento_do_revert?: string | null;
          backed_up_at?: string | null;
          enrolled_at?: string | null;
          enrollment_id?: string | null;
          enrollment_status?: Database['public']['Enums']['enrollment_status'] | null;
          lead_id?: string | null;
          lost_at?: string | null;
          motivo?: string | null;
          new_assigned_to?: string | null;
          prev_assigned_to?: string | null;
          scheduled_start_at?: string | null;
        };
        Update: {
          assigned_no_momento_do_revert?: string | null;
          backed_up_at?: string | null;
          enrolled_at?: string | null;
          enrollment_id?: string | null;
          enrollment_status?: Database['public']['Enums']['enrollment_status'] | null;
          lead_id?: string | null;
          lost_at?: string | null;
          motivo?: string | null;
          new_assigned_to?: string | null;
          prev_assigned_to?: string | null;
          scheduled_start_at?: string | null;
        };
        Relationships: [];
      };
      _bkp_wa_invalid_reopen_20260914: {
        Row: {
          backup_at: string | null;
          cadence_id: string | null;
          completed_at: string | null;
          current_step: number | null;
          enrolled_at: string | null;
          enrolled_by: string | null;
          id: string | null;
          lead_id: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          next_step_due: string | null;
          org_id: string | null;
          pending_assigned_to: string | null;
          scheduled_start_at: string | null;
          snooze_count: number | null;
          status: Database['public']['Enums']['enrollment_status'] | null;
          updated_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          backup_at?: string | null;
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          id?: string | null;
          lead_id?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Update: {
          backup_at?: string | null;
          cadence_id?: string | null;
          completed_at?: string | null;
          current_step?: number | null;
          enrolled_at?: string | null;
          enrolled_by?: string | null;
          id?: string | null;
          lead_id?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string | null;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number | null;
          status?: Database['public']['Enums']['enrollment_status'] | null;
          updated_at?: string | null;
        };
        Relationships: [];
      };
      _plano_redistrib_leadbroker_20261116: {
        Row: {
          dono_antes: string;
          dono_antes_nome: string;
          empresa: string | null;
          lead_id: string;
          motivo: string | null;
          novo_dono: string;
          novo_dono_nome: string;
          onda: number;
          org_id: string;
          scheduled_start_at: string;
        };
        ComputedFields: never;
        Insert: {
          dono_antes: string;
          dono_antes_nome: string;
          empresa?: string | null;
          lead_id: string;
          motivo?: string | null;
          novo_dono: string;
          novo_dono_nome: string;
          onda: number;
          org_id: string;
          scheduled_start_at: string;
        };
        Update: {
          dono_antes?: string;
          dono_antes_nome?: string;
          empresa?: string | null;
          lead_id?: string;
          motivo?: string | null;
          novo_dono?: string;
          novo_dono_nome?: string;
          onda?: number;
          org_id?: string;
          scheduled_start_at?: string;
        };
        Relationships: [];
      };
      activity_templates: {
        Row: {
          channel: Database['public']['Enums']['channel_type'];
          created_at: string;
          created_by: string | null;
          id: string;
          instructions: string;
          name: string;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          channel: Database['public']['Enums']['channel_type'];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instructions?: string;
          name: string;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          channel?: Database['public']['Enums']['channel_type'];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          instructions?: string;
          name?: string;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'activity_templates_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      activity_type_variations: {
        Row: {
          call_provider: string | null;
          channel: Database['public']['Enums']['channel_type'];
          created_at: string;
          id: string;
          label: string;
          org_id: string;
          sort_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          call_provider?: string | null;
          channel: Database['public']['Enums']['channel_type'];
          created_at?: string;
          id?: string;
          label: string;
          org_id: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          call_provider?: string | null;
          channel?: Database['public']['Enums']['channel_type'];
          created_at?: string;
          id?: string;
          label?: string;
          org_id?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'activity_type_variations_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_usage: {
        Row: {
          daily_limit: number;
          generation_count: number;
          id: string;
          org_id: string;
          tokens_used: number;
          usage_date: string;
        };
        ComputedFields: never;
        Insert: {
          daily_limit: number;
          generation_count?: number;
          id?: string;
          org_id: string;
          tokens_used?: number;
          usage_date?: string;
        };
        Update: {
          daily_limit?: number;
          generation_count?: number;
          id?: string;
          org_id?: string;
          tokens_used?: number;
          usage_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ai_usage_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      anti_no_show_enrollments: {
        Row: {
          booked_at: string;
          calendar_event_id: string | null;
          completed_at: string | null;
          completed_reason: string | null;
          confirmation_source: string | null;
          confirmed_at: string | null;
          context: string;
          created_at: string;
          enrolled_at: string;
          id: string;
          lead_id: string;
          meeting_starts_at: string;
          org_id: string;
          phase: string;
          recovery_opened_at: string | null;
          sdr_user_id: string | null;
          source: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          booked_at?: string;
          calendar_event_id?: string | null;
          completed_at?: string | null;
          completed_reason?: string | null;
          confirmation_source?: string | null;
          confirmed_at?: string | null;
          context: string;
          created_at?: string;
          enrolled_at?: string;
          id?: string;
          lead_id: string;
          meeting_starts_at: string;
          org_id: string;
          phase: string;
          recovery_opened_at?: string | null;
          sdr_user_id?: string | null;
          source: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          booked_at?: string;
          calendar_event_id?: string | null;
          completed_at?: string | null;
          completed_reason?: string | null;
          confirmation_source?: string | null;
          confirmed_at?: string | null;
          context?: string;
          created_at?: string;
          enrolled_at?: string;
          id?: string;
          lead_id?: string;
          meeting_starts_at?: string;
          org_id?: string;
          phase?: string;
          recovery_opened_at?: string | null;
          sdr_user_id?: string | null;
          source?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'anti_no_show_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'anti_no_show_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'anti_no_show_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'anti_no_show_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'anti_no_show_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'anti_no_show_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'anti_no_show_enrollments_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      anti_no_show_runs: {
        Row: {
          created_at: string;
          detail: string | null;
          enrollment_id: string;
          id: string;
          meeting_starts_at: string;
          org_id: string;
          scheduled_activity_id: string | null;
          status: string;
          step_key: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          detail?: string | null;
          enrollment_id: string;
          id?: string;
          meeting_starts_at: string;
          org_id: string;
          scheduled_activity_id?: string | null;
          status: string;
          step_key: string;
        };
        Update: {
          created_at?: string;
          detail?: string | null;
          enrollment_id?: string;
          id?: string;
          meeting_starts_at?: string;
          org_id?: string;
          scheduled_activity_id?: string | null;
          status?: string;
          step_key?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'anti_no_show_runs_enrollment_id_fkey';
            columns: ['enrollment_id'];
            isOneToOne: false;
            referencedRelation: 'anti_no_show_enrollments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'anti_no_show_runs_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      anti_no_show_steps: {
        Row: {
          active: boolean;
          anchor: string;
          business_day_offset: number | null;
          channel: string;
          clock_hour: number | null;
          clock_minute: number | null;
          context: string;
          created_at: string;
          id: string;
          message_template_id: string | null;
          min_hours_before_meeting: number | null;
          mode: string;
          not_before_hour_brt: number | null;
          offset_minutes: number | null;
          only_if_unconfirmed: boolean;
          org_id: string;
          phase: string;
          quiet_hours_exempt: boolean;
          skip_if_booked_within_hours: number | null;
          step_key: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          anchor: string;
          business_day_offset?: number | null;
          channel: string;
          clock_hour?: number | null;
          clock_minute?: number | null;
          context: string;
          created_at?: string;
          id?: string;
          message_template_id?: string | null;
          min_hours_before_meeting?: number | null;
          mode: string;
          not_before_hour_brt?: number | null;
          offset_minutes?: number | null;
          only_if_unconfirmed?: boolean;
          org_id: string;
          phase: string;
          quiet_hours_exempt?: boolean;
          skip_if_booked_within_hours?: number | null;
          step_key: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          anchor?: string;
          business_day_offset?: number | null;
          channel?: string;
          clock_hour?: number | null;
          clock_minute?: number | null;
          context?: string;
          created_at?: string;
          id?: string;
          message_template_id?: string | null;
          min_hours_before_meeting?: number | null;
          mode?: string;
          not_before_hour_brt?: number | null;
          offset_minutes?: number | null;
          only_if_unconfirmed?: boolean;
          org_id?: string;
          phase?: string;
          quiet_hours_exempt?: boolean;
          skip_if_booked_within_hours?: number | null;
          step_key?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'anti_no_show_steps_message_template_id_fkey';
            columns: ['message_template_id'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'anti_no_show_steps_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      api_keys: {
        Row: {
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          is_active: boolean;
          key_hash: string;
          key_prefix: string;
          last_used_at: string | null;
          name: string;
          org_id: string;
          scopes: string[];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          key_hash: string;
          key_prefix: string;
          last_used_at?: string | null;
          name: string;
          org_id: string;
          scopes?: string[];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          is_active?: boolean;
          key_hash?: string;
          key_prefix?: string;
          last_used_at?: string | null;
          name?: string;
          org_id?: string;
          scopes?: string[];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'api_keys_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      api_secrets: {
        Row: {
          created_at: string;
          name: string;
          revoked_at: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          name: string;
          revoked_at?: string | null;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          name?: string;
          revoked_at?: string | null;
          token_hash?: string;
        };
        Relationships: [];
      };
      api4com_connections: {
        Row: {
          api_key_encrypted: string | null;
          api4com_extension_id: string | null;
          base_url: string;
          created_at: string;
          id: string;
          org_id: string;
          ramal: string;
          sip_domain: string | null;
          sip_password_encrypted: string | null;
          status: string;
          synced_at: string | null;
          updated_at: string;
          user_id: string;
          webphone_enabled: boolean;
        };
        ComputedFields: never;
        Insert: {
          api_key_encrypted?: string | null;
          api4com_extension_id?: string | null;
          base_url?: string;
          created_at?: string;
          id?: string;
          org_id: string;
          ramal: string;
          sip_domain?: string | null;
          sip_password_encrypted?: string | null;
          status?: string;
          synced_at?: string | null;
          updated_at?: string;
          user_id: string;
          webphone_enabled?: boolean;
        };
        Update: {
          api_key_encrypted?: string | null;
          api4com_extension_id?: string | null;
          base_url?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          ramal?: string;
          sip_domain?: string | null;
          sip_password_encrypted?: string | null;
          status?: string;
          synced_at?: string | null;
          updated_at?: string;
          user_id?: string;
          webphone_enabled?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'api4com_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      api4com_org_settings: {
        Row: {
          api_key_encrypted: string;
          base_url: string;
          created_at: string;
          id: string;
          last_synced_at: string | null;
          org_id: string;
          sip_domain: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          api_key_encrypted: string;
          base_url?: string;
          created_at?: string;
          id?: string;
          last_synced_at?: string | null;
          org_id: string;
          sip_domain?: string | null;
          updated_at?: string;
        };
        Update: {
          api_key_encrypted?: string;
          base_url?: string;
          created_at?: string;
          id?: string;
          last_synced_at?: string | null;
          org_id?: string;
          sip_domain?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'api4com_org_settings_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      apollo_connections: {
        Row: {
          api_key_encrypted: string;
          created_at: string;
          id: string;
          org_id: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          api_key_encrypted: string;
          created_at?: string;
          id?: string;
          org_id: string;
          status?: string;
          updated_at?: string;
        };
        Update: {
          api_key_encrypted?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'apollo_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      apollo_export_perdidos_20260905: {
        Row: {
          apollo_contact_id: string | null;
          email: string | null;
          empresa: string | null;
          exported_at: string | null;
          first_name: string | null;
          job_title: string | null;
          last_name: string | null;
          lead_id: string | null;
          lote: number | null;
          motivo: string | null;
          rn: number | null;
          telefone: string | null;
          website: string | null;
        };
        ComputedFields: never;
        Insert: {
          apollo_contact_id?: string | null;
          email?: string | null;
          empresa?: string | null;
          exported_at?: string | null;
          first_name?: string | null;
          job_title?: string | null;
          last_name?: string | null;
          lead_id?: string | null;
          lote?: number | null;
          motivo?: string | null;
          rn?: number | null;
          telefone?: string | null;
          website?: string | null;
        };
        Update: {
          apollo_contact_id?: string | null;
          email?: string | null;
          empresa?: string | null;
          exported_at?: string | null;
          first_name?: string | null;
          job_title?: string | null;
          last_name?: string | null;
          lead_id?: string | null;
          lote?: number | null;
          motivo?: string | null;
          rn?: number | null;
          telefone?: string | null;
          website?: string | null;
        };
        Relationships: [];
      };
      apollo_saved_searches: {
        Row: {
          created_at: string;
          filters: NonNullable<Json>;
          id: string;
          name: string;
          org_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          name: string;
          org_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          name?: string;
          org_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'apollo_saved_searches_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      app_flags: {
        Row: {
          allow_org_ids: string[];
          allow_user_ids: string[];
          enabled: boolean;
          key: string;
          note: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          allow_org_ids?: string[];
          allow_user_ids?: string[];
          enabled?: boolean;
          key: string;
          note?: string | null;
          updated_at?: string;
        };
        Update: {
          allow_org_ids?: string[];
          allow_user_ids?: string[];
          enabled?: boolean;
          key?: string;
          note?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_log: {
        Row: {
          action: string;
          created_at: string;
          id: string;
          ip_address: string | null;
          metadata: Json | null;
          org_id: string;
          resource_id: string | null;
          resource_type: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          metadata?: Json | null;
          org_id: string;
          resource_id?: string | null;
          resource_type: string;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          id?: string;
          ip_address?: string | null;
          metadata?: Json | null;
          org_id?: string;
          resource_id?: string | null;
          resource_type?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'audit_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      bdr_cadence_links: {
        Row: {
          created_at: string;
          email_cadence_id: string;
          janela_abertura_dias: number;
          org_id: string;
          phone_cadence_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email_cadence_id: string;
          janela_abertura_dias?: number;
          org_id: string;
          phone_cadence_id: string;
        };
        Update: {
          created_at?: string;
          email_cadence_id?: string;
          janela_abertura_dias?: number;
          org_id?: string;
          phone_cadence_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'bdr_cadence_links_email_cadence_id_fkey';
            columns: ['email_cadence_id'];
            isOneToOne: false;
            referencedRelation: 'cadences';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'bdr_cadence_links_phone_cadence_id_fkey';
            columns: ['phone_cadence_id'];
            isOneToOne: true;
            referencedRelation: 'cadences';
            referencedColumns: ['id'];
          },
        ];
      };
      business_holidays: {
        Row: {
          created_at: string;
          holiday_date: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          holiday_date: string;
          name: string;
        };
        Update: {
          created_at?: string;
          holiday_date?: string;
          name?: string;
        };
        Relationships: [];
      };
      cadence_enrollments: {
        Row: {
          cadence_id: string;
          completed_at: string | null;
          current_step: number;
          enrolled_at: string;
          enrolled_by: string | null;
          execution_id: string | null;
          id: string;
          lead_id: string;
          lease_owner: string | null;
          lease_until: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          next_step_due: string | null;
          org_id: string;
          pending_assigned_to: string | null;
          scheduled_start_at: string | null;
          snooze_count: number;
          status: Database['public']['Enums']['enrollment_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          cadence_id: string;
          completed_at?: string | null;
          current_step?: number;
          enrolled_at?: string;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string;
          lead_id: string;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id: string;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number;
          status?: Database['public']['Enums']['enrollment_status'];
          updated_at?: string;
        };
        Update: {
          cadence_id?: string;
          completed_at?: string | null;
          current_step?: number;
          enrolled_at?: string;
          enrolled_by?: string | null;
          execution_id?: string | null;
          id?: string;
          lead_id?: string;
          lease_owner?: string | null;
          lease_until?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          next_step_due?: string | null;
          org_id?: string;
          pending_assigned_to?: string | null;
          scheduled_start_at?: string | null;
          snooze_count?: number;
          status?: Database['public']['Enums']['enrollment_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cadence_enrollments_cadence_id_fkey';
            columns: ['cadence_id'];
            isOneToOne: false;
            referencedRelation: 'cadences';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_loss_reason_id_fkey';
            columns: ['loss_reason_id'];
            isOneToOne: false;
            referencedRelation: 'loss_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_enrollments_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      cadence_step_executions: {
        Row: {
          attempt: number;
          cadence_id: string;
          call_sid: string | null;
          channel: string;
          claimed_at: string;
          claims: number;
          confirmed_at: string | null;
          confirmed_event_id: string | null;
          created_at: string;
          enrollment_id: string;
          evento: string | null;
          execution_id: string;
          interaction_id: string | null;
          last_claimed_at: string;
          lease_owner: string | null;
          lease_until: string | null;
          org_id: string;
          release_motivo: string | null;
          released_at: string | null;
          step_id: string;
          step_order: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempt?: number;
          cadence_id: string;
          call_sid?: string | null;
          channel: string;
          claimed_at?: string;
          claims?: number;
          confirmed_at?: string | null;
          confirmed_event_id?: string | null;
          created_at?: string;
          enrollment_id: string;
          evento?: string | null;
          execution_id: string;
          interaction_id?: string | null;
          last_claimed_at?: string;
          lease_owner?: string | null;
          lease_until?: string | null;
          org_id: string;
          release_motivo?: string | null;
          released_at?: string | null;
          step_id: string;
          step_order: number;
          updated_at?: string;
        };
        Update: {
          attempt?: number;
          cadence_id?: string;
          call_sid?: string | null;
          channel?: string;
          claimed_at?: string;
          claims?: number;
          confirmed_at?: string | null;
          confirmed_event_id?: string | null;
          created_at?: string;
          enrollment_id?: string;
          evento?: string | null;
          execution_id?: string;
          interaction_id?: string | null;
          last_claimed_at?: string;
          lease_owner?: string | null;
          lease_until?: string | null;
          org_id?: string;
          release_motivo?: string | null;
          released_at?: string | null;
          step_id?: string;
          step_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cadence_step_executions_enrollment_id_fkey';
            columns: ['enrollment_id'];
            isOneToOne: false;
            referencedRelation: 'cadence_enrollments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_step_executions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      cadence_steps: {
        Row: {
          ab_distribution: number;
          ab_enabled: boolean;
          ab_enabled_at: string | null;
          ab_winner_at: string | null;
          ab_winner_variant: string | null;
          activity_name: string | null;
          ai_personalization: boolean;
          auto_send: boolean;
          cadence_id: string;
          call_provider: string | null;
          channel: Database['public']['Enums']['channel_type'];
          created_at: string;
          delay_days: number;
          delay_hours: number;
          id: string;
          instructions: string | null;
          reply_type: string;
          step_order: number;
          template_id: string | null;
          template_id_b: string | null;
        };
        ComputedFields: never;
        Insert: {
          ab_distribution?: number;
          ab_enabled?: boolean;
          ab_enabled_at?: string | null;
          ab_winner_at?: string | null;
          ab_winner_variant?: string | null;
          activity_name?: string | null;
          ai_personalization?: boolean;
          auto_send?: boolean;
          cadence_id: string;
          call_provider?: string | null;
          channel: Database['public']['Enums']['channel_type'];
          created_at?: string;
          delay_days?: number;
          delay_hours?: number;
          id?: string;
          instructions?: string | null;
          reply_type?: string;
          step_order: number;
          template_id?: string | null;
          template_id_b?: string | null;
        };
        Update: {
          ab_distribution?: number;
          ab_enabled?: boolean;
          ab_enabled_at?: string | null;
          ab_winner_at?: string | null;
          ab_winner_variant?: string | null;
          activity_name?: string | null;
          ai_personalization?: boolean;
          auto_send?: boolean;
          cadence_id?: string;
          call_provider?: string | null;
          channel?: Database['public']['Enums']['channel_type'];
          created_at?: string;
          delay_days?: number;
          delay_hours?: number;
          id?: string;
          instructions?: string | null;
          reply_type?: string;
          step_order?: number;
          template_id?: string | null;
          template_id_b?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'cadence_steps_cadence_id_fkey';
            columns: ['cadence_id'];
            isOneToOne: false;
            referencedRelation: 'cadences';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_steps_template_id_b_fkey';
            columns: ['template_id_b'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadence_steps_template_id_fkey';
            columns: ['template_id'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['id'];
          },
        ];
      };
      cadences: {
        Row: {
          auto_loss_after_days: number | null;
          auto_loss_reason_id: string | null;
          created_at: string;
          created_by: string | null;
          deleted_at: string | null;
          description: string | null;
          executor: string;
          id: string;
          name: string;
          org_id: string;
          origin: string;
          priority: string;
          sdr_switch_allowed: boolean;
          status: Database['public']['Enums']['cadence_status'];
          test_mode: boolean;
          total_steps: number;
          type: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          auto_loss_after_days?: number | null;
          auto_loss_reason_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          executor?: string;
          id?: string;
          name: string;
          org_id: string;
          origin?: string;
          priority?: string;
          sdr_switch_allowed?: boolean;
          status?: Database['public']['Enums']['cadence_status'];
          test_mode?: boolean;
          total_steps?: number;
          type?: string;
          updated_at?: string;
        };
        Update: {
          auto_loss_after_days?: number | null;
          auto_loss_reason_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          deleted_at?: string | null;
          description?: string | null;
          executor?: string;
          id?: string;
          name?: string;
          org_id?: string;
          origin?: string;
          priority?: string;
          sdr_switch_allowed?: boolean;
          status?: Database['public']['Enums']['cadence_status'];
          test_mode?: boolean;
          total_steps?: number;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'cadences_auto_loss_reason_id_fkey';
            columns: ['auto_loss_reason_id'];
            isOneToOne: false;
            referencedRelation: 'loss_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'cadences_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      calendar_connections: {
        Row: {
          access_token_encrypted: string;
          calendar_email: string;
          created_at: string;
          id: string;
          org_id: string;
          refresh_token_encrypted: string;
          status: Database['public']['Enums']['connection_status'];
          token_expires_at: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          access_token_encrypted: string;
          calendar_email: string;
          created_at?: string;
          id?: string;
          org_id: string;
          refresh_token_encrypted: string;
          status?: Database['public']['Enums']['connection_status'];
          token_expires_at: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          access_token_encrypted?: string;
          calendar_email?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          refresh_token_encrypted?: string;
          status?: Database['public']['Enums']['connection_status'];
          token_expires_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calendar_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      calendar_slots: {
        Row: {
          closer_id: string;
          created_at: string;
          id: string;
          meeting_request_id: string;
          org_id: string;
          slot_end: string;
          slot_start: string;
        };
        ComputedFields: never;
        Insert: {
          closer_id: string;
          created_at?: string;
          id?: string;
          meeting_request_id: string;
          org_id: string;
          slot_end: string;
          slot_start: string;
        };
        Update: {
          closer_id?: string;
          created_at?: string;
          id?: string;
          meeting_request_id?: string;
          org_id?: string;
          slot_end?: string;
          slot_start?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calendar_slots_meeting_request_id_fkey';
            columns: ['meeting_request_id'];
            isOneToOne: false;
            referencedRelation: 'meeting_requests';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'calendar_slots_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      call_daily_targets: {
        Row: {
          created_at: string;
          daily_target: number;
          id: string;
          org_id: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          daily_target?: number;
          id?: string;
          org_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          daily_target?: number;
          id?: string;
          org_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'call_daily_targets_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      call_feedback: {
        Row: {
          call_id: string;
          content: string;
          created_at: string;
          id: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          call_id: string;
          content: string;
          created_at?: string;
          id?: string;
          user_id: string;
        };
        Update: {
          call_id?: string;
          content?: string;
          created_at?: string;
          id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'call_feedback_call_id_fkey';
            columns: ['call_id'];
            isOneToOne: false;
            referencedRelation: 'calls';
            referencedColumns: ['id'];
          },
        ];
      };
      call_qualifications: {
        Row: {
          answers: Json | null;
          attempts: number;
          call_id: string;
          confidence: number | null;
          cost_usd: number | null;
          created_at: string;
          error: string | null;
          id: string;
          interest: string | null;
          latency_ms: number | null;
          model: string | null;
          needs_review: boolean;
          needs_review_reasons: string[] | null;
          next_step_suggestion: string | null;
          objections: Json | null;
          org_id: string;
          outcome: string | null;
          provider: string;
          status: string;
          summary: string | null;
          transcript_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          answers?: Json | null;
          attempts?: number;
          call_id: string;
          confidence?: number | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          interest?: string | null;
          latency_ms?: number | null;
          model?: string | null;
          needs_review?: boolean;
          needs_review_reasons?: string[] | null;
          next_step_suggestion?: string | null;
          objections?: Json | null;
          org_id: string;
          outcome?: string | null;
          provider: string;
          status: string;
          summary?: string | null;
          transcript_id?: string | null;
          updated_at?: string;
        };
        Update: {
          answers?: Json | null;
          attempts?: number;
          call_id?: string;
          confidence?: number | null;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          interest?: string | null;
          latency_ms?: number | null;
          model?: string | null;
          needs_review?: boolean;
          needs_review_reasons?: string[] | null;
          next_step_suggestion?: string | null;
          objections?: Json | null;
          org_id?: string;
          outcome?: string | null;
          provider?: string;
          status?: string;
          summary?: string | null;
          transcript_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'call_qualifications_call_id_fkey';
            columns: ['call_id'];
            isOneToOne: false;
            referencedRelation: 'calls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'call_qualifications_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'call_qualifications_transcript_id_fkey';
            columns: ['transcript_id'];
            isOneToOne: false;
            referencedRelation: 'call_transcripts_v2';
            referencedColumns: ['id'];
          },
        ];
      };
      call_transcripts_v2: {
        Row: {
          attempts: number;
          audio_seconds: number | null;
          call_id: string;
          cost_usd: number | null;
          created_at: string;
          error: string | null;
          id: string;
          latency_ms: number | null;
          model: string | null;
          org_id: string;
          provider: string;
          speakers_count: number | null;
          status: string;
          text: string | null;
          updated_at: string;
          utterances: Json | null;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          audio_seconds?: number | null;
          call_id: string;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          latency_ms?: number | null;
          model?: string | null;
          org_id: string;
          provider: string;
          speakers_count?: number | null;
          status: string;
          text?: string | null;
          updated_at?: string;
          utterances?: Json | null;
        };
        Update: {
          attempts?: number;
          audio_seconds?: number | null;
          call_id?: string;
          cost_usd?: number | null;
          created_at?: string;
          error?: string | null;
          id?: string;
          latency_ms?: number | null;
          model?: string | null;
          org_id?: string;
          provider?: string;
          speakers_count?: number | null;
          status?: string;
          text?: string | null;
          updated_at?: string;
          utterances?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: 'call_transcripts_v2_call_id_fkey';
            columns: ['call_id'];
            isOneToOne: false;
            referencedRelation: 'calls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'call_transcripts_v2_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      callface_events: {
        Row: {
          call_id: string | null;
          id: string;
          lead_matched: boolean | null;
          ok: boolean | null;
          payload: NonNullable<Json>;
          reason: string | null;
          received_at: string;
          result: Json | null;
        };
        ComputedFields: never;
        Insert: {
          call_id?: string | null;
          id?: string;
          lead_matched?: boolean | null;
          ok?: boolean | null;
          payload: NonNullable<Json>;
          reason?: string | null;
          received_at?: string;
          result?: Json | null;
        };
        Update: {
          call_id?: string | null;
          id?: string;
          lead_matched?: boolean | null;
          ok?: boolean | null;
          payload?: NonNullable<Json>;
          reason?: string | null;
          received_at?: string;
          result?: Json | null;
        };
        Relationships: [];
      };
      calls: {
        Row: {
          answered_at: string | null;
          connected: boolean;
          contact_id: string | null;
          cost: number | null;
          created_at: string;
          destination: string;
          duration_seconds: number;
          hangup_cause: string | null;
          id: string;
          is_important: boolean;
          lead_id: string | null;
          metadata: Json | null;
          notes: string | null;
          org_id: string;
          origin: string;
          recording_storage_path: string | null;
          recording_url: string | null;
          sdr_disposition: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome: Database['public']['Enums']['call_status'] | null;
          started_at: string;
          status: Database['public']['Enums']['call_status'];
          transcription: string | null;
          transcription_error: string | null;
          transcription_status: string | null;
          type: Database['public']['Enums']['call_type'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          answered_at?: string | null;
          connected?: boolean;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string;
          destination: string;
          duration_seconds?: number;
          hangup_cause?: string | null;
          id?: string;
          is_important?: boolean;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id: string;
          origin: string;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string;
          status?: Database['public']['Enums']['call_status'];
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          answered_at?: string | null;
          connected?: boolean;
          contact_id?: string | null;
          cost?: number | null;
          created_at?: string;
          destination?: string;
          duration_seconds?: number;
          hangup_cause?: string | null;
          id?: string;
          is_important?: boolean;
          lead_id?: string | null;
          metadata?: Json | null;
          notes?: string | null;
          org_id?: string;
          origin?: string;
          recording_storage_path?: string | null;
          recording_url?: string | null;
          sdr_disposition?: Database['public']['Enums']['call_disposition'] | null;
          sdr_outcome?: Database['public']['Enums']['call_status'] | null;
          started_at?: string;
          status?: Database['public']['Enums']['call_status'];
          transcription?: string | null;
          transcription_error?: string | null;
          transcription_status?: string | null;
          type?: Database['public']['Enums']['call_type'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'calls_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'lead_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'calls_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'calls_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'calls_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'calls_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'calls_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'calls_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'calls_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      closer_booking_holds: {
        Row: {
          calendar_event_id: string | null;
          closer_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          lead_id: string | null;
          org_id: string;
          released_at: string | null;
          slot_end: string;
          slot_start: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          calendar_event_id?: string | null;
          closer_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_id?: string | null;
          org_id: string;
          released_at?: string | null;
          slot_end: string;
          slot_start: string;
          status?: string;
        };
        Update: {
          calendar_event_id?: string | null;
          closer_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_id?: string | null;
          org_id?: string;
          released_at?: string | null;
          slot_end?: string;
          slot_start?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'closer_booking_holds_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'closer_booking_holds_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      closer_calendar_connections: {
        Row: {
          access_token_encrypted: string;
          calendar_email: string;
          closer_id: string;
          connected_at: string;
          created_at: string;
          id: string;
          last_error_at: string | null;
          org_id: string;
          refresh_token_encrypted: string;
          status: string;
          status_detail: string | null;
          token_expires_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          access_token_encrypted: string;
          calendar_email: string;
          closer_id: string;
          connected_at?: string;
          created_at?: string;
          id?: string;
          last_error_at?: string | null;
          org_id: string;
          refresh_token_encrypted: string;
          status: string;
          status_detail?: string | null;
          token_expires_at: string;
          updated_at?: string;
        };
        Update: {
          access_token_encrypted?: string;
          calendar_email?: string;
          closer_id?: string;
          connected_at?: string;
          created_at?: string;
          id?: string;
          last_error_at?: string | null;
          org_id?: string;
          refresh_token_encrypted?: string;
          status?: string;
          status_detail?: string | null;
          token_expires_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'closer_calendar_connections_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_calendar_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      closer_calendar_events: {
        Row: {
          actor_user_id: string | null;
          closer_id: string;
          created_at: string;
          detail: string | null;
          id: string;
          kind: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          closer_id: string;
          created_at?: string;
          detail?: string | null;
          id?: string;
          kind: string;
          org_id: string;
        };
        Update: {
          actor_user_id?: string | null;
          closer_id?: string;
          created_at?: string;
          detail?: string | null;
          id?: string;
          kind?: string;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'closer_calendar_events_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_calendar_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      closer_calendar_invites: {
        Row: {
          closer_id: string;
          created_at: string;
          created_by: string | null;
          expires_at: string;
          id: string;
          oauth_state_expires_at: string | null;
          oauth_state_hash: string | null;
          org_id: string;
          revoked_at: string | null;
          token_hash: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          closer_id: string;
          created_at?: string;
          created_by?: string | null;
          expires_at: string;
          id?: string;
          oauth_state_expires_at?: string | null;
          oauth_state_hash?: string | null;
          org_id: string;
          revoked_at?: string | null;
          token_hash: string;
          used_at?: string | null;
        };
        Update: {
          closer_id?: string;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string;
          id?: string;
          oauth_state_expires_at?: string | null;
          oauth_state_hash?: string | null;
          org_id?: string;
          revoked_at?: string | null;
          token_hash?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'closer_calendar_invites_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_calendar_invites_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      closer_feedback_requests: {
        Row: {
          closer_id: string;
          comment: string | null;
          created_at: string;
          decisor_presente: boolean | null;
          divergencias: string[] | null;
          expires_at: string;
          id: string;
          lead_id: string;
          oportunidade_qualificada: boolean | null;
          org_id: string;
          qualificacao_aderente:
            | Database['public']['Enums']['closer_qualificacao_aderencia']
            | null;
          rating: number | null;
          reminder_count: number;
          reminder_sent_at: string | null;
          responded_at: string | null;
          result: Database['public']['Enums']['closer_feedback_result'] | null;
          sent_at: string | null;
          token: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          closer_id: string;
          comment?: string | null;
          created_at?: string;
          decisor_presente?: boolean | null;
          divergencias?: string[] | null;
          expires_at?: string;
          id?: string;
          lead_id: string;
          oportunidade_qualificada?: boolean | null;
          org_id: string;
          qualificacao_aderente?:
            | Database['public']['Enums']['closer_qualificacao_aderencia']
            | null;
          rating?: number | null;
          reminder_count?: number;
          reminder_sent_at?: string | null;
          responded_at?: string | null;
          result?: Database['public']['Enums']['closer_feedback_result'] | null;
          sent_at?: string | null;
          token?: string;
          updated_at?: string;
        };
        Update: {
          closer_id?: string;
          comment?: string | null;
          created_at?: string;
          decisor_presente?: boolean | null;
          divergencias?: string[] | null;
          expires_at?: string;
          id?: string;
          lead_id?: string;
          oportunidade_qualificada?: boolean | null;
          org_id?: string;
          qualificacao_aderente?:
            | Database['public']['Enums']['closer_qualificacao_aderencia']
            | null;
          rating?: number | null;
          reminder_count?: number;
          reminder_sent_at?: string | null;
          responded_at?: string | null;
          result?: Database['public']['Enums']['closer_feedback_result'] | null;
          sent_at?: string | null;
          token?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'closer_feedback_requests_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'closer_feedback_requests_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      closers: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          email: string;
          id: string;
          name: string;
          org_id: string;
          phone: string | null;
          scheduling_enabled: boolean;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          email: string;
          id?: string;
          name: string;
          org_id: string;
          phone?: string | null;
          scheduling_enabled?: boolean;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          email?: string;
          id?: string;
          name?: string;
          org_id?: string;
          phone?: string | null;
          scheduling_enabled?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'closers_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      confirmacoes_reuniao: {
        Row: {
          atualizado_em: string;
          calendar_id: string | null;
          confirmado_at: string | null;
          criado_em: string;
          enviado_d1_at: string | null;
          enviado_dia_at: string | null;
          event_id: string | null;
          id: number;
          lead_id: string | null;
          ligacao_enviada_at: string | null;
          ligacao_resultado: string | null;
          ligacao_tentativas: number;
          link_enviado_at: string | null;
          link_reuniao: string | null;
          nome: string | null;
          reagendou_at: string | null;
          responsavel: string | null;
          reuniao_em: string;
          sdr: string | null;
          status_d1: string | null;
          status_dia: string | null;
          telefone: string;
          ultimo_erro: string | null;
          wamid_d1: string | null;
          wamid_dia: string | null;
          wamid_link: string | null;
        };
        ComputedFields: never;
        Insert: {
          atualizado_em?: string;
          calendar_id?: string | null;
          confirmado_at?: string | null;
          criado_em?: string;
          enviado_d1_at?: string | null;
          enviado_dia_at?: string | null;
          event_id?: string | null;
          id?: number;
          lead_id?: string | null;
          ligacao_enviada_at?: string | null;
          ligacao_resultado?: string | null;
          ligacao_tentativas?: number;
          link_enviado_at?: string | null;
          link_reuniao?: string | null;
          nome?: string | null;
          reagendou_at?: string | null;
          responsavel?: string | null;
          reuniao_em: string;
          sdr?: string | null;
          status_d1?: string | null;
          status_dia?: string | null;
          telefone: string;
          ultimo_erro?: string | null;
          wamid_d1?: string | null;
          wamid_dia?: string | null;
          wamid_link?: string | null;
        };
        Update: {
          atualizado_em?: string;
          calendar_id?: string | null;
          confirmado_at?: string | null;
          criado_em?: string;
          enviado_d1_at?: string | null;
          enviado_dia_at?: string | null;
          event_id?: string | null;
          id?: number;
          lead_id?: string | null;
          ligacao_enviada_at?: string | null;
          ligacao_resultado?: string | null;
          ligacao_tentativas?: number;
          link_enviado_at?: string | null;
          link_reuniao?: string | null;
          nome?: string | null;
          reagendou_at?: string | null;
          responsavel?: string | null;
          reuniao_em?: string;
          sdr?: string | null;
          status_d1?: string | null;
          status_dia?: string | null;
          telefone?: string;
          ultimo_erro?: string | null;
          wamid_d1?: string | null;
          wamid_dia?: string | null;
          wamid_link?: string | null;
        };
        Relationships: [];
      };
      contact_consent_evidence: {
        Row: {
          channel: string;
          contact_identity: string;
          created_at: string;
          created_by: string | null;
          evidence: NonNullable<Json>;
          id: string;
          kind: string;
          lead_id: string;
          org_id: string;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          channel: string;
          contact_identity: string;
          created_at?: string;
          created_by?: string | null;
          evidence?: NonNullable<Json>;
          id?: string;
          kind: string;
          lead_id: string;
          org_id: string;
          source: string;
        };
        Update: {
          channel?: string;
          contact_identity?: string;
          created_at?: string;
          created_by?: string | null;
          evidence?: NonNullable<Json>;
          id?: string;
          kind?: string;
          lead_id?: string;
          org_id?: string;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contact_consent_evidence_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_consent_evidence_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_consent_evidence_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_consent_evidence_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'contact_consent_evidence_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'contact_consent_evidence_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'contact_consent_evidence_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      contact_holds: {
        Row: {
          created_at: string;
          id: string;
          lead_id: string;
          org_id: string;
          origem: string;
          tipo: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          lead_id: string;
          org_id: string;
          origem?: string;
          tipo: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          lead_id?: string;
          org_id?: string;
          origem?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'contact_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'contact_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'contact_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'contact_holds_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'contact_holds_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      conversation_ownership: {
        Row: {
          automation_mode: string;
          channel: string;
          contact_id: string | null;
          contact_identity: string;
          created_at: string;
          id: string;
          lead_id: string;
          org_id: string;
          owner_user_id: string | null;
          provider: string | null;
          sender_instance_id: string | null;
          status: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          automation_mode?: string;
          channel: string;
          contact_id?: string | null;
          contact_identity: string;
          created_at?: string;
          id?: string;
          lead_id: string;
          org_id: string;
          owner_user_id?: string | null;
          provider?: string | null;
          sender_instance_id?: string | null;
          status?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          automation_mode?: string;
          channel?: string;
          contact_id?: string | null;
          contact_identity?: string;
          created_at?: string;
          id?: string;
          lead_id?: string;
          org_id?: string;
          owner_user_id?: string | null;
          provider?: string | null;
          sender_instance_id?: string | null;
          status?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'conversation_ownership_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'lead_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'conversation_ownership_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'conversation_ownership_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'conversation_ownership_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      conversation_ownership_events: {
        Row: {
          actor_source: string;
          actor_user_id: string | null;
          channel: string;
          contact_identity: string;
          created_at: string;
          from_user_id: string | null;
          from_version: number | null;
          id: string;
          kind: string;
          lead_id: string;
          org_id: string;
          ownership_id: string;
          reason: string | null;
          to_user_id: string | null;
          to_version: number;
        };
        ComputedFields: never;
        Insert: {
          actor_source: string;
          actor_user_id?: string | null;
          channel: string;
          contact_identity: string;
          created_at?: string;
          from_user_id?: string | null;
          from_version?: number | null;
          id?: string;
          kind: string;
          lead_id: string;
          org_id: string;
          ownership_id: string;
          reason?: string | null;
          to_user_id?: string | null;
          to_version: number;
        };
        Update: {
          actor_source?: string;
          actor_user_id?: string | null;
          channel?: string;
          contact_identity?: string;
          created_at?: string;
          from_user_id?: string | null;
          from_version?: number | null;
          id?: string;
          kind?: string;
          lead_id?: string;
          org_id?: string;
          ownership_id?: string;
          reason?: string | null;
          to_user_id?: string | null;
          to_version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'conversation_ownership_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'conversation_ownership_events_ownership_id_fkey';
            columns: ['ownership_id'];
            isOneToOne: false;
            referencedRelation: 'conversation_ownership';
            referencedColumns: ['id'];
          },
        ];
      };
      copiloto_app_users: {
        Row: {
          active: boolean;
          created_at: string;
          email: string;
          name: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          created_at?: string;
          email: string;
          name?: string | null;
          user_id: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          email?: string;
          name?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      copiloto_call_sessions: {
        Row: {
          created_at: string;
          ended_at: string | null;
          id: string;
          lead_briefing: string | null;
          lead_id: string | null;
          local_session_id: string;
          started_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          lead_briefing?: string | null;
          lead_id?: string | null;
          local_session_id: string;
          started_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          ended_at?: string | null;
          id?: string;
          lead_briefing?: string | null;
          lead_id?: string | null;
          local_session_id?: string;
          started_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'copiloto_call_sessions_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'copiloto_app_users';
            referencedColumns: ['user_id'];
          },
        ];
      };
      copiloto_call_transcripts: {
        Row: {
          call_session_id: string;
          id: number;
          seq: number;
          speaker: string;
          spoken_at: string | null;
          text: string;
        };
        ComputedFields: never;
        Insert: {
          call_session_id: string;
          id?: never;
          seq: number;
          speaker: string;
          spoken_at?: string | null;
          text: string;
        };
        Update: {
          call_session_id?: string;
          id?: never;
          seq?: number;
          speaker?: string;
          spoken_at?: string | null;
          text?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'copiloto_call_transcripts_call_session_id_fkey';
            columns: ['call_session_id'];
            isOneToOne: false;
            referencedRelation: 'copiloto_call_sessions';
            referencedColumns: ['id'];
          },
        ];
      };
      copiloto_proxy_usage: {
        Row: {
          created_at: string;
          id: number;
          model: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          model?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: never;
          model?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'copiloto_proxy_usage_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'copiloto_app_users';
            referencedColumns: ['user_id'];
          },
        ];
      };
      crm_auto_update_shadow_log: {
        Row: {
          applied: boolean;
          applied_at: string | null;
          call_id: string;
          created_at: string;
          id: string;
          input_snapshot: NonNullable<Json>;
          lead_id: string | null;
          mode: string;
          org_id: string;
          proposed_changes: Json | null;
          qualification_completed_at: string | null;
          qualification_id: string | null;
          rules_version: string;
          skip_reason: string | null;
          verdict: string;
        };
        ComputedFields: never;
        Insert: {
          applied?: boolean;
          applied_at?: string | null;
          call_id: string;
          created_at?: string;
          id?: string;
          input_snapshot?: NonNullable<Json>;
          lead_id?: string | null;
          mode: string;
          org_id: string;
          proposed_changes?: Json | null;
          qualification_completed_at?: string | null;
          qualification_id?: string | null;
          rules_version: string;
          skip_reason?: string | null;
          verdict: string;
        };
        Update: {
          applied?: boolean;
          applied_at?: string | null;
          call_id?: string;
          created_at?: string;
          id?: string;
          input_snapshot?: NonNullable<Json>;
          lead_id?: string | null;
          mode?: string;
          org_id?: string;
          proposed_changes?: Json | null;
          qualification_completed_at?: string | null;
          qualification_id?: string | null;
          rules_version?: string;
          skip_reason?: string | null;
          verdict?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'crm_auto_update_shadow_log_call_id_fkey';
            columns: ['call_id'];
            isOneToOne: true;
            referencedRelation: 'calls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_qualification_id_fkey';
            columns: ['qualification_id'];
            isOneToOne: false;
            referencedRelation: 'call_qualifications';
            referencedColumns: ['id'];
          },
        ];
      };
      crm_connections: {
        Row: {
          created_at: string;
          credentials_encrypted: string;
          crm_provider: Database['public']['Enums']['crm_type'];
          default_pipeline_id: string | null;
          default_responsible_user_id: string | null;
          default_stage_id: string | null;
          field_mapping: Json | null;
          id: string;
          last_sync_at: string | null;
          org_id: string;
          status: Database['public']['Enums']['connection_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          credentials_encrypted: string;
          crm_provider: Database['public']['Enums']['crm_type'];
          default_pipeline_id?: string | null;
          default_responsible_user_id?: string | null;
          default_stage_id?: string | null;
          field_mapping?: Json | null;
          id?: string;
          last_sync_at?: string | null;
          org_id: string;
          status?: Database['public']['Enums']['connection_status'];
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          credentials_encrypted?: string;
          crm_provider?: Database['public']['Enums']['crm_type'];
          default_pipeline_id?: string | null;
          default_responsible_user_id?: string | null;
          default_stage_id?: string | null;
          field_mapping?: Json | null;
          id?: string;
          last_sync_at?: string | null;
          org_id?: string;
          status?: Database['public']['Enums']['connection_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'crm_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      crm_sync_log: {
        Row: {
          connection_id: string;
          created_at: string;
          direction: Database['public']['Enums']['sync_direction'];
          duration_ms: number | null;
          error_details: Json | null;
          errors: number;
          id: string;
          records_synced: number;
        };
        ComputedFields: never;
        Insert: {
          connection_id: string;
          created_at?: string;
          direction: Database['public']['Enums']['sync_direction'];
          duration_ms?: number | null;
          error_details?: Json | null;
          errors?: number;
          id?: string;
          records_synced?: number;
        };
        Update: {
          connection_id?: string;
          created_at?: string;
          direction?: Database['public']['Enums']['sync_direction'];
          duration_ms?: number | null;
          error_details?: Json | null;
          errors?: number;
          id?: string;
          records_synced?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'crm_sync_log_connection_id_fkey';
            columns: ['connection_id'];
            isOneToOne: false;
            referencedRelation: 'crm_connections';
            referencedColumns: ['id'];
          },
        ];
      };
      custom_fields: {
        Row: {
          created_at: string;
          field_name: string;
          field_type: string;
          id: string;
          is_required_lost: boolean;
          is_required_meeting: boolean;
          is_required_won: boolean;
          is_visible: boolean;
          options: Json | null;
          org_id: string;
          sort_order: number;
          system_key: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          field_name: string;
          field_type: string;
          id?: string;
          is_required_lost?: boolean;
          is_required_meeting?: boolean;
          is_required_won?: boolean;
          is_visible?: boolean;
          options?: Json | null;
          org_id: string;
          sort_order?: number;
          system_key?: string | null;
        };
        Update: {
          created_at?: string;
          field_name?: string;
          field_type?: string;
          id?: string;
          is_required_lost?: boolean;
          is_required_meeting?: boolean;
          is_required_won?: boolean;
          is_visible?: boolean;
          options?: Json | null;
          org_id?: string;
          sort_order?: number;
          system_key?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'custom_fields_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      daily_activity_goals: {
        Row: {
          created_at: string;
          id: string;
          org_id: string;
          target: number;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          org_id: string;
          target?: number;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          org_id?: string;
          target?: number;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_activity_goals_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      decision_events: {
        Row: {
          actor_user_id: string | null;
          created_at: string;
          event_type: string;
          id: string;
          idempotency_key: string;
          lead_id: string;
          model_version: string;
          org_id: string;
          payload: NonNullable<Json>;
          source: string;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id?: string | null;
          created_at?: string;
          event_type: string;
          id?: string;
          idempotency_key: string;
          lead_id: string;
          model_version: string;
          org_id: string;
          payload?: NonNullable<Json>;
          source: string;
        };
        Update: {
          actor_user_id?: string | null;
          created_at?: string;
          event_type?: string;
          id?: string;
          idempotency_key?: string;
          lead_id?: string;
          model_version?: string;
          org_id?: string;
          payload?: NonNullable<Json>;
          source?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'decision_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'decision_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'decision_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'decision_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'decision_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'decision_events_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'decision_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      dossie_cache: {
        Row: {
          atualizado_em: string | null;
          cnpj: string | null;
          criado_em: string | null;
          dossie: string | null;
          empresa: string | null;
          fatos: Json | null;
          fonte: string | null;
          lead_id: string;
          telefone: string | null;
        };
        ComputedFields: never;
        Insert: {
          atualizado_em?: string | null;
          cnpj?: string | null;
          criado_em?: string | null;
          dossie?: string | null;
          empresa?: string | null;
          fatos?: Json | null;
          fonte?: string | null;
          lead_id: string;
          telefone?: string | null;
        };
        Update: {
          atualizado_em?: string | null;
          cnpj?: string | null;
          criado_em?: string | null;
          dossie?: string | null;
          empresa?: string | null;
          fatos?: Json | null;
          fonte?: string | null;
          lead_id?: string;
          telefone?: string | null;
        };
        Relationships: [];
      };
      dry_run_site_check: {
        Row: {
          checked_at: string;
          cnpj: string | null;
          empresa: string | null;
          id: string;
          lead_id: string | null;
          maps_website: string | null;
          payload_site: string | null;
          site_final: string | null;
          would_delete: boolean | null;
        };
        ComputedFields: never;
        Insert: {
          checked_at?: string;
          cnpj?: string | null;
          empresa?: string | null;
          id?: string;
          lead_id?: string | null;
          maps_website?: string | null;
          payload_site?: string | null;
          site_final?: string | null;
          would_delete?: boolean | null;
        };
        Update: {
          checked_at?: string;
          cnpj?: string | null;
          empresa?: string | null;
          id?: string;
          lead_id?: string | null;
          maps_website?: string | null;
          payload_site?: string | null;
          site_final?: string | null;
          would_delete?: boolean | null;
        };
        Relationships: [];
      };
      email_blacklist: {
        Row: {
          created_at: string;
          domain: string;
          id: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          domain: string;
          id?: string;
          org_id: string;
        };
        Update: {
          created_at?: string;
          domain?: string;
          id?: string;
          org_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'email_blacklist_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      email_conversations: {
        Row: {
          created_at: string;
          estado: string;
          humano_user_id: string | null;
          id: string;
          lead_id: string;
          lock_owner: string | null;
          lock_until: string | null;
          mailbox_user_id: string;
          org_id: string;
          thread_id: string;
          trocas_sem_avanco: number;
          ultima_msg_ia_at: string | null;
          ultima_msg_lead_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          estado?: string;
          humano_user_id?: string | null;
          id?: string;
          lead_id: string;
          lock_owner?: string | null;
          lock_until?: string | null;
          mailbox_user_id: string;
          org_id: string;
          thread_id: string;
          trocas_sem_avanco?: number;
          ultima_msg_ia_at?: string | null;
          ultima_msg_lead_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          estado?: string;
          humano_user_id?: string | null;
          id?: string;
          lead_id?: string;
          lock_owner?: string | null;
          lock_until?: string | null;
          mailbox_user_id?: string;
          org_id?: string;
          thread_id?: string;
          trocas_sem_avanco?: number;
          ultima_msg_ia_at?: string | null;
          ultima_msg_lead_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'email_conversations_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_conversations_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_conversations_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_conversations_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_conversations_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_conversations_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_conversations_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      email_inbound: {
        Row: {
          body_text: string | null;
          conversation_id: string | null;
          created_at: string;
          from_email: string | null;
          gmail_message_id: string;
          id: string;
          in_reply_to: string | null;
          internal_date: string | null;
          kind: string;
          lead_id: string | null;
          mailbox_user_id: string;
          org_id: string;
          processed_at: string | null;
          rfc_message_id: string | null;
          snippet: string | null;
          subject: string | null;
          thread_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          body_text?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          from_email?: string | null;
          gmail_message_id: string;
          id?: string;
          in_reply_to?: string | null;
          internal_date?: string | null;
          kind?: string;
          lead_id?: string | null;
          mailbox_user_id: string;
          org_id: string;
          processed_at?: string | null;
          rfc_message_id?: string | null;
          snippet?: string | null;
          subject?: string | null;
          thread_id?: string | null;
        };
        Update: {
          body_text?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          from_email?: string | null;
          gmail_message_id?: string;
          id?: string;
          in_reply_to?: string | null;
          internal_date?: string | null;
          kind?: string;
          lead_id?: string | null;
          mailbox_user_id?: string;
          org_id?: string;
          processed_at?: string | null;
          rfc_message_id?: string | null;
          snippet?: string | null;
          subject?: string | null;
          thread_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'email_inbound_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_inbound_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_inbound_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_inbound_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_inbound_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_inbound_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_inbound_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      email_reply_intents: {
        Row: {
          body_html: string | null;
          conversation_id: string;
          created_at: string;
          erro: string | null;
          estado: string;
          gmail_message_id: string | null;
          id: string;
          org_id: string;
          owner: string | null;
          responde_a: string[];
          rfc_message_id: string;
          subject: string | null;
          tentativas: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          body_html?: string | null;
          conversation_id: string;
          created_at?: string;
          erro?: string | null;
          estado?: string;
          gmail_message_id?: string | null;
          id?: string;
          org_id: string;
          owner?: string | null;
          responde_a?: string[];
          rfc_message_id: string;
          subject?: string | null;
          tentativas?: number;
          updated_at?: string;
        };
        Update: {
          body_html?: string | null;
          conversation_id?: string;
          created_at?: string;
          erro?: string | null;
          estado?: string;
          gmail_message_id?: string | null;
          id?: string;
          org_id?: string;
          owner?: string | null;
          responde_a?: string[];
          rfc_message_id?: string;
          subject?: string | null;
          tentativas?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'email_reply_intents_conversation_id_fkey';
            columns: ['conversation_id'];
            isOneToOne: false;
            referencedRelation: 'email_conversations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_reply_intents_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      email_suppressions: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          lead_id: string | null;
          org_id: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          lead_id?: string | null;
          org_id: string;
          reason?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          lead_id?: string | null;
          org_id?: string;
          reason?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'email_suppressions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_suppressions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_suppressions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'email_suppressions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_suppressions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_suppressions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'email_suppressions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      enrichment_attempts: {
        Row: {
          created_at: string;
          duration_ms: number | null;
          error_message: string | null;
          id: string;
          lead_id: string;
          provider: string;
          response_data: Json | null;
          status: Database['public']['Enums']['enrichment_status'];
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          duration_ms?: number | null;
          error_message?: string | null;
          id?: string;
          lead_id: string;
          provider: string;
          response_data?: Json | null;
          status: Database['public']['Enums']['enrichment_status'];
        };
        Update: {
          created_at?: string;
          duration_ms?: number | null;
          error_message?: string | null;
          id?: string;
          lead_id?: string;
          provider?: string;
          response_data?: Json | null;
          status?: Database['public']['Enums']['enrichment_status'];
        };
        Relationships: [
          {
            foreignKeyName: 'enrichment_attempts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'enrichment_attempts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'enrichment_attempts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'enrichment_attempts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'enrichment_attempts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'enrichment_attempts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
        ];
      };
      external_step_events: {
        Row: {
          aplicado: boolean;
          call_sid: string | null;
          enrollment_id: string | null;
          event_id: string;
          evento: string;
          execution_id: string | null;
          motivo: string | null;
          org_id: string;
          payload: NonNullable<Json>;
          received_at: string;
        };
        ComputedFields: never;
        Insert: {
          aplicado?: boolean;
          call_sid?: string | null;
          enrollment_id?: string | null;
          event_id: string;
          evento: string;
          execution_id?: string | null;
          motivo?: string | null;
          org_id: string;
          payload?: NonNullable<Json>;
          received_at?: string;
        };
        Update: {
          aplicado?: boolean;
          call_sid?: string | null;
          enrollment_id?: string | null;
          event_id?: string;
          evento?: string;
          execution_id?: string | null;
          motivo?: string | null;
          org_id?: string;
          payload?: NonNullable<Json>;
          received_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'external_step_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      faxina_log: {
        Row: {
          cnpj: string | null;
          dados: Json | null;
          empresa: string | null;
          executado_em: string;
          id: number;
          lead_id: string | null;
          motivo: string | null;
          telefone: string | null;
        };
        ComputedFields: never;
        Insert: {
          cnpj?: string | null;
          dados?: Json | null;
          empresa?: string | null;
          executado_em?: string;
          id?: number;
          lead_id?: string | null;
          motivo?: string | null;
          telefone?: string | null;
        };
        Update: {
          cnpj?: string | null;
          dados?: Json | null;
          empresa?: string | null;
          executado_em?: string;
          id?: number;
          lead_id?: string | null;
          motivo?: string | null;
          telefone?: string | null;
        };
        Relationships: [];
      };
      fit_score_rules: {
        Row: {
          created_at: string;
          field: string;
          id: string;
          operator: string;
          org_id: string;
          points: number;
          sort_order: number;
          value: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          field: string;
          id?: string;
          operator: string;
          org_id: string;
          points: number;
          sort_order?: number;
          value?: string | null;
        };
        Update: {
          created_at?: string;
          field?: string;
          id?: string;
          operator?: string;
          org_id?: string;
          points?: number;
          sort_order?: number;
          value?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'fit_score_rules_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      gmail_connections: {
        Row: {
          access_token_encrypted: string;
          bdr_ai: boolean;
          cached_signature: string | null;
          created_at: string;
          custom_signature: string | null;
          daily_cap: number | null;
          email_address: string;
          history_id: string | null;
          id: string;
          last_processed_internal_date: string | null;
          org_id: string;
          paused_reason: string | null;
          refresh_token_encrypted: string;
          signature_cached_at: string | null;
          status: Database['public']['Enums']['connection_status'];
          token_expires_at: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          access_token_encrypted: string;
          bdr_ai?: boolean;
          cached_signature?: string | null;
          created_at?: string;
          custom_signature?: string | null;
          daily_cap?: number | null;
          email_address: string;
          history_id?: string | null;
          id?: string;
          last_processed_internal_date?: string | null;
          org_id: string;
          paused_reason?: string | null;
          refresh_token_encrypted: string;
          signature_cached_at?: string | null;
          status?: Database['public']['Enums']['connection_status'];
          token_expires_at: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          access_token_encrypted?: string;
          bdr_ai?: boolean;
          cached_signature?: string | null;
          created_at?: string;
          custom_signature?: string | null;
          daily_cap?: number | null;
          email_address?: string;
          history_id?: string | null;
          id?: string;
          last_processed_internal_date?: string | null;
          org_id?: string;
          paused_reason?: string | null;
          refresh_token_encrypted?: string;
          signature_cached_at?: string | null;
          status?: Database['public']['Enums']['connection_status'];
          token_expires_at?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'gmail_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      goals: {
        Row: {
          activities_target: number;
          conversion_target: number;
          created_at: string;
          created_by: string;
          id: string;
          leads_finished_target: number | null;
          leads_opened_target: number;
          meetings_held_target: number;
          meetings_scheduled_target: number;
          month: string;
          opportunity_target: number;
          org_id: string;
          sao_target: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          activities_target?: number;
          conversion_target?: number;
          created_at?: string;
          created_by: string;
          id?: string;
          leads_finished_target?: number | null;
          leads_opened_target?: number;
          meetings_held_target?: number;
          meetings_scheduled_target?: number;
          month: string;
          opportunity_target?: number;
          org_id: string;
          sao_target?: number;
          updated_at?: string;
        };
        Update: {
          activities_target?: number;
          conversion_target?: number;
          created_at?: string;
          created_by?: string;
          id?: string;
          leads_finished_target?: number | null;
          leads_opened_target?: number;
          meetings_held_target?: number;
          meetings_scheduled_target?: number;
          month?: string;
          opportunity_target?: number;
          org_id?: string;
          sao_target?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'goals_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      goals_per_user: {
        Row: {
          activities_target: number;
          calls_connected_target: number;
          calls_target: number;
          conversion_target: number;
          created_at: string;
          id: string;
          leads_opened_target: number;
          meetings_held_target: number;
          meetings_scheduled_target: number;
          month: string;
          opportunity_target: number;
          org_id: string;
          sao_target: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          activities_target?: number;
          calls_connected_target?: number;
          calls_target?: number;
          conversion_target?: number;
          created_at?: string;
          id?: string;
          leads_opened_target?: number;
          meetings_held_target?: number;
          meetings_scheduled_target?: number;
          month: string;
          opportunity_target?: number;
          org_id: string;
          sao_target?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          activities_target?: number;
          calls_connected_target?: number;
          calls_target?: number;
          conversion_target?: number;
          created_at?: string;
          id?: string;
          leads_opened_target?: number;
          meetings_held_target?: number;
          meetings_scheduled_target?: number;
          month?: string;
          opportunity_target?: number;
          org_id?: string;
          sao_target?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'goals_per_user_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      interactions: {
        Row: {
          ai_generated: boolean;
          cadence_id: string | null;
          channel: Database['public']['Enums']['channel_type'];
          contact_id: string | null;
          created_at: string;
          external_id: string | null;
          id: string;
          lead_id: string;
          message_content: string | null;
          metadata: Json | null;
          org_id: string;
          original_template_id: string | null;
          performed_by: string | null;
          step_id: string | null;
          type: Database['public']['Enums']['interaction_type'];
        };
        ComputedFields: never;
        Insert: {
          ai_generated?: boolean;
          cadence_id?: string | null;
          channel: Database['public']['Enums']['channel_type'];
          contact_id?: string | null;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          lead_id: string;
          message_content?: string | null;
          metadata?: Json | null;
          org_id: string;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type: Database['public']['Enums']['interaction_type'];
        };
        Update: {
          ai_generated?: boolean;
          cadence_id?: string | null;
          channel?: Database['public']['Enums']['channel_type'];
          contact_id?: string | null;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          lead_id?: string;
          message_content?: string | null;
          metadata?: Json | null;
          org_id?: string;
          original_template_id?: string | null;
          performed_by?: string | null;
          step_id?: string | null;
          type?: Database['public']['Enums']['interaction_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'interactions_cadence_id_fkey';
            columns: ['cadence_id'];
            isOneToOne: false;
            referencedRelation: 'cadences';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'lead_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'interactions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'interactions_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'interactions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_original_template_id_fkey';
            columns: ['original_template_id'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'interactions_step_id_fkey';
            columns: ['step_id'];
            isOneToOne: false;
            referencedRelation: 'cadence_steps';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_assignment_members: {
        Row: {
          capacity: number | null;
          created_at: string;
          eligible: boolean;
          id: string;
          org_id: string;
          position: number;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          capacity?: number | null;
          created_at?: string;
          eligible?: boolean;
          id?: string;
          org_id: string;
          position?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          capacity?: number | null;
          created_at?: string;
          eligible?: boolean;
          id?: string;
          org_id?: string;
          position?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_assignment_members_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_assignment_policies: {
        Row: {
          created_at: string;
          cursor_user_id: string | null;
          cursor_version: number;
          default_capacity: number | null;
          enabled: boolean;
          id: string;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          cursor_user_id?: string | null;
          cursor_version?: number;
          default_capacity?: number | null;
          enabled?: boolean;
          id?: string;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          cursor_user_id?: string | null;
          cursor_version?: number;
          default_capacity?: number | null;
          enabled?: boolean;
          id?: string;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_assignment_policies_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_contacts: {
        Row: {
          created_at: string;
          emails: NonNullable<Json>;
          first_name: string | null;
          id: string;
          is_primary: boolean;
          job_title: string | null;
          last_name: string | null;
          lead_id: string;
          org_id: string;
          phones: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          emails?: NonNullable<Json>;
          first_name?: string | null;
          id?: string;
          is_primary?: boolean;
          job_title?: string | null;
          last_name?: string | null;
          lead_id: string;
          org_id: string;
          phones?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          emails?: NonNullable<Json>;
          first_name?: string | null;
          id?: string;
          is_primary?: boolean;
          job_title?: string | null;
          last_name?: string | null;
          lead_id?: string;
          org_id?: string;
          phones?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_contacts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_contacts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_contacts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_contacts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_contacts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_contacts_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_contacts_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_import_errors: {
        Row: {
          cnpj: string | null;
          created_at: string;
          error_message: string;
          id: string;
          import_id: string;
          kind: string;
          row_number: number;
        };
        ComputedFields: never;
        Insert: {
          cnpj?: string | null;
          created_at?: string;
          error_message: string;
          id?: string;
          import_id: string;
          kind?: string;
          row_number: number;
        };
        Update: {
          cnpj?: string | null;
          created_at?: string;
          error_message?: string;
          id?: string;
          import_id?: string;
          kind?: string;
          row_number?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_import_errors_import_id_fkey';
            columns: ['import_id'];
            isOneToOne: false;
            referencedRelation: 'lead_imports';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_imports: {
        Row: {
          created_at: string;
          created_by: string | null;
          duplicate_count: number;
          error_count: number;
          file_name: string;
          id: string;
          lead_source: string | null;
          org_id: string;
          processed_rows: number;
          status: Database['public']['Enums']['import_status'];
          success_count: number;
          total_rows: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          duplicate_count?: number;
          error_count?: number;
          file_name: string;
          id?: string;
          lead_source?: string | null;
          org_id: string;
          processed_rows?: number;
          status?: Database['public']['Enums']['import_status'];
          success_count?: number;
          total_rows?: number;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          duplicate_count?: number;
          error_count?: number;
          file_name?: string;
          id?: string;
          lead_source?: string | null;
          org_id?: string;
          processed_rows?: number;
          status?: Database['public']['Enums']['import_status'];
          success_count?: number;
          total_rows?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_imports_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_message_status_events: {
        Row: {
          created_at: string;
          id: string;
          message_id: string;
          occurred_at: string;
          org_id: string;
          raw: Json | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          message_id: string;
          occurred_at: string;
          org_id: string;
          raw?: Json | null;
          status: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          message_id?: string;
          occurred_at?: string;
          org_id?: string;
          raw?: Json | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_message_status_events_message_id_fkey';
            columns: ['message_id'];
            isOneToOne: false;
            referencedRelation: 'lead_messages';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_message_status_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_message_unmatched: {
        Row: {
          body_text: string | null;
          channel: string;
          connection_id: string | null;
          created_at: string;
          id: string;
          media: Json | null;
          occurred_at: string;
          org_id: string;
          our_address: string | null;
          provider: string;
          provider_message_id: string;
          reason: string;
          their_address: string | null;
        };
        ComputedFields: never;
        Insert: {
          body_text?: string | null;
          channel: string;
          connection_id?: string | null;
          created_at?: string;
          id?: string;
          media?: Json | null;
          occurred_at: string;
          org_id: string;
          our_address?: string | null;
          provider: string;
          provider_message_id: string;
          reason: string;
          their_address?: string | null;
        };
        Update: {
          body_text?: string | null;
          channel?: string;
          connection_id?: string | null;
          created_at?: string;
          id?: string;
          media?: Json | null;
          occurred_at?: string;
          org_id?: string;
          our_address?: string | null;
          provider?: string;
          provider_message_id?: string;
          reason?: string;
          their_address?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_message_unmatched_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_messages: {
        Row: {
          ai_generated: boolean;
          body_html: string | null;
          body_text: string | null;
          channel: string;
          connection_id: string | null;
          created_at: string;
          direction: string;
          id: string;
          lead_address: string | null;
          lead_contact_id: string | null;
          lead_id: string;
          media: Json | null;
          occurred_at: string;
          org_id: string;
          our_address: string | null;
          provider: string;
          provider_message_id: string;
          rfc_message_id: string | null;
          sent_by: string | null;
          subject: string | null;
          thread_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          ai_generated?: boolean;
          body_html?: string | null;
          body_text?: string | null;
          channel: string;
          connection_id?: string | null;
          created_at?: string;
          direction: string;
          id?: string;
          lead_address?: string | null;
          lead_contact_id?: string | null;
          lead_id: string;
          media?: Json | null;
          occurred_at: string;
          org_id: string;
          our_address?: string | null;
          provider: string;
          provider_message_id: string;
          rfc_message_id?: string | null;
          sent_by?: string | null;
          subject?: string | null;
          thread_id?: string | null;
        };
        Update: {
          ai_generated?: boolean;
          body_html?: string | null;
          body_text?: string | null;
          channel?: string;
          connection_id?: string | null;
          created_at?: string;
          direction?: string;
          id?: string;
          lead_address?: string | null;
          lead_contact_id?: string | null;
          lead_id?: string;
          media?: Json | null;
          occurred_at?: string;
          org_id?: string;
          our_address?: string | null;
          provider?: string;
          provider_message_id?: string;
          rfc_message_id?: string | null;
          sent_by?: string | null;
          subject?: string | null;
          thread_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_messages_lead_contact_id_fkey';
            columns: ['lead_contact_id'];
            isOneToOne: false;
            referencedRelation: 'lead_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_messages_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_messages_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_messages_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_messages_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_messages_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_messages_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_messages_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      lead_phone_flags: {
        Row: {
          call_id: string | null;
          cleared_at: string | null;
          cleared_by: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          lead_id: string;
          org_id: string;
          phone_digits: string;
          reason: string | null;
          source: string;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          call_id?: string | null;
          cleared_at?: string | null;
          cleared_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_id: string;
          org_id: string;
          phone_digits: string;
          reason?: string | null;
          source: string;
          status: string;
          updated_at?: string;
        };
        Update: {
          call_id?: string | null;
          cleared_at?: string | null;
          cleared_by?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          lead_id?: string;
          org_id?: string;
          phone_digits?: string;
          reason?: string | null;
          source?: string;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'lead_phone_flags_call_id_fkey';
            columns: ['call_id'];
            isOneToOne: false;
            referencedRelation: 'calls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'lead_phone_flags_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      leadbroker_sdr_rotation: {
        Row: {
          next_sdr: string;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          next_sdr: string;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          next_sdr?: string;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      leads: {
        Row: {
          archived_at: string | null;
          assigned_to: string | null;
          callface_enviado_at: string | null;
          canal: string | null;
          closer_id: string | null;
          cnae: string | null;
          cnpj: string | null;
          contacted_at: string | null;
          created_at: string;
          created_by: string | null;
          custom_field_values: NonNullable<Json>;
          deleted_at: string | null;
          email: string | null;
          email_bounced_at: string | null;
          emails: Json | null;
          endereco: Json | null;
          engagement_score: number | null;
          enriched_at: string | null;
          enrichment_status: Database['public']['Enums']['enrichment_status'];
          faturamento_estimado: number | null;
          first_name: string | null;
          fit_score: number | null;
          id: string;
          import_id: string | null;
          instagram: string | null;
          is_inbound: boolean;
          job_title: string | null;
          last_name: string | null;
          lead_source: string | null;
          linkedin: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          lost_at: string | null;
          meeting_held_at: string | null;
          meeting_no_show_at: string | null;
          meeting_scheduled_at: string | null;
          meeting_starts_at: string | null;
          nome_fantasia: string | null;
          notes: string | null;
          org_id: string;
          phones: Json | null;
          porte: string | null;
          qualified_at: string | null;
          razao_social: string | null;
          segmento: string | null;
          situacao_cadastral: string | null;
          socios: Json | null;
          source_id: string | null;
          status: Database['public']['Enums']['lead_status'];
          telefone: string | null;
          updated_at: string;
          website: string | null;
          whatsapp_abordado_at: string | null;
          whatsapp_invalid_at: string | null;
          won_at: string | null;
          won_by: string | null;
          phone_digits: string | null;
        };
        ComputedFields: 'phone_digits';
        Insert: {
          archived_at?: string | null;
          assigned_to?: string | null;
          callface_enviado_at?: string | null;
          canal?: string | null;
          closer_id?: string | null;
          cnae?: string | null;
          cnpj?: string | null;
          contacted_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_field_values?: NonNullable<Json>;
          deleted_at?: string | null;
          email?: string | null;
          email_bounced_at?: string | null;
          emails?: Json | null;
          endereco?: Json | null;
          engagement_score?: number | null;
          enriched_at?: string | null;
          enrichment_status?: Database['public']['Enums']['enrichment_status'];
          faturamento_estimado?: number | null;
          first_name?: string | null;
          fit_score?: number | null;
          id?: string;
          import_id?: string | null;
          instagram?: string | null;
          is_inbound?: boolean;
          job_title?: string | null;
          last_name?: string | null;
          lead_source?: string | null;
          linkedin?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          meeting_held_at?: string | null;
          meeting_no_show_at?: string | null;
          meeting_scheduled_at?: string | null;
          meeting_starts_at?: string | null;
          nome_fantasia?: string | null;
          notes?: string | null;
          org_id: string;
          phones?: Json | null;
          porte?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          segmento?: string | null;
          situacao_cadastral?: string | null;
          socios?: Json | null;
          source_id?: string | null;
          status?: Database['public']['Enums']['lead_status'];
          telefone?: string | null;
          updated_at?: string;
          website?: string | null;
          whatsapp_abordado_at?: string | null;
          whatsapp_invalid_at?: string | null;
          won_at?: string | null;
          won_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          assigned_to?: string | null;
          callface_enviado_at?: string | null;
          canal?: string | null;
          closer_id?: string | null;
          cnae?: string | null;
          cnpj?: string | null;
          contacted_at?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_field_values?: NonNullable<Json>;
          deleted_at?: string | null;
          email?: string | null;
          email_bounced_at?: string | null;
          emails?: Json | null;
          endereco?: Json | null;
          engagement_score?: number | null;
          enriched_at?: string | null;
          enrichment_status?: Database['public']['Enums']['enrichment_status'];
          faturamento_estimado?: number | null;
          first_name?: string | null;
          fit_score?: number | null;
          id?: string;
          import_id?: string | null;
          instagram?: string | null;
          is_inbound?: boolean;
          job_title?: string | null;
          last_name?: string | null;
          lead_source?: string | null;
          linkedin?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          meeting_held_at?: string | null;
          meeting_no_show_at?: string | null;
          meeting_scheduled_at?: string | null;
          meeting_starts_at?: string | null;
          nome_fantasia?: string | null;
          notes?: string | null;
          org_id?: string;
          phones?: Json | null;
          porte?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          segmento?: string | null;
          situacao_cadastral?: string | null;
          socios?: Json | null;
          source_id?: string | null;
          status?: Database['public']['Enums']['lead_status'];
          telefone?: string | null;
          updated_at?: string;
          website?: string | null;
          whatsapp_abordado_at?: string | null;
          whatsapp_invalid_at?: string | null;
          won_at?: string | null;
          won_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'leads_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_import_id_fkey';
            columns: ['import_id'];
            isOneToOne: false;
            referencedRelation: 'lead_imports';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_loss_reason_id_fkey';
            columns: ['loss_reason_id'];
            isOneToOne: false;
            referencedRelation: 'loss_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      leads_hard_deleted: {
        Row: {
          deleted_at: string;
          id: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          deleted_at?: string;
          id: string;
          org_id: string;
        };
        Update: {
          deleted_at?: string;
          id?: string;
          org_id?: string;
        };
        Relationships: [];
      };
      lista_ana_tallis_20261022: {
        Row: {
          assigned_to: string | null;
          canal: string | null;
          cnae: string | null;
          created_at: string | null;
          dia: number | null;
          e164: string | null;
          email: string | null;
          empresa: string | null;
          enviado_at: string | null;
          erro: string | null;
          first_name: string | null;
          id: string | null;
          liberar_em: string | null;
          lost_at: string | null;
          motivo: string | null;
          nome: string | null;
          nome_fantasia: string | null;
          ordem: number | null;
          razao_social: string | null;
          reservado_at: string | null;
          resposta: string | null;
          resposta_at: string | null;
          segmento: string | null;
          tel: string | null;
          variante: string | null;
          wamid: string | null;
        };
        ComputedFields: never;
        Insert: {
          assigned_to?: string | null;
          canal?: string | null;
          cnae?: string | null;
          created_at?: string | null;
          dia?: number | null;
          e164?: string | null;
          email?: string | null;
          empresa?: string | null;
          enviado_at?: string | null;
          erro?: string | null;
          first_name?: string | null;
          id?: string | null;
          liberar_em?: string | null;
          lost_at?: string | null;
          motivo?: string | null;
          nome?: string | null;
          nome_fantasia?: string | null;
          ordem?: number | null;
          razao_social?: string | null;
          reservado_at?: string | null;
          resposta?: string | null;
          resposta_at?: string | null;
          segmento?: string | null;
          tel?: string | null;
          variante?: string | null;
          wamid?: string | null;
        };
        Update: {
          assigned_to?: string | null;
          canal?: string | null;
          cnae?: string | null;
          created_at?: string | null;
          dia?: number | null;
          e164?: string | null;
          email?: string | null;
          empresa?: string | null;
          enviado_at?: string | null;
          erro?: string | null;
          first_name?: string | null;
          id?: string | null;
          liberar_em?: string | null;
          lost_at?: string | null;
          motivo?: string | null;
          nome?: string | null;
          nome_fantasia?: string | null;
          ordem?: number | null;
          razao_social?: string | null;
          reservado_at?: string | null;
          resposta?: string | null;
          resposta_at?: string | null;
          segmento?: string | null;
          tel?: string | null;
          variante?: string | null;
          wamid?: string | null;
        };
        Relationships: [];
      };
      lista_ana_tallis_requeue_20261119: {
        Row: {
          e164: string | null;
          enviado_at: string | null;
          id: string | null;
          wamid: string | null;
        };
        ComputedFields: never;
        Insert: {
          e164?: string | null;
          enviado_at?: string | null;
          id?: string | null;
          wamid?: string | null;
        };
        Update: {
          e164?: string | null;
          enviado_at?: string | null;
          id?: string | null;
          wamid?: string | null;
        };
        Relationships: [];
      };
      lista_consentimento_wa_20260919: {
        Row: {
          atualizado_resposta_at: string | null;
          canal: string | null;
          empresa: string | null;
          enviado_at: string | null;
          erro_envio: string | null;
          historico_respostas: NonNullable<Json>;
          intencao: string | null;
          lead_criado_em: string | null;
          lead_id: string;
          lead_source: string | null;
          motivo_exclusao: string | null;
          motivo_perda: string | null;
          nome: string | null;
          onda: number | null;
          primeiro_nome: string | null;
          respondido_at: string | null;
          resposta: string | null;
          resposta_texto: string | null;
          sobrenome: string | null;
          status: string | null;
          status_envio: string | null;
          telefone_e164: string | null;
          wamid: string | null;
        };
        ComputedFields: never;
        Insert: {
          atualizado_resposta_at?: string | null;
          canal?: string | null;
          empresa?: string | null;
          enviado_at?: string | null;
          erro_envio?: string | null;
          historico_respostas?: NonNullable<Json>;
          intencao?: string | null;
          lead_criado_em?: string | null;
          lead_id: string;
          lead_source?: string | null;
          motivo_exclusao?: string | null;
          motivo_perda?: string | null;
          nome?: string | null;
          onda?: number | null;
          primeiro_nome?: string | null;
          respondido_at?: string | null;
          resposta?: string | null;
          resposta_texto?: string | null;
          sobrenome?: string | null;
          status?: string | null;
          status_envio?: string | null;
          telefone_e164?: string | null;
          wamid?: string | null;
        };
        Update: {
          atualizado_resposta_at?: string | null;
          canal?: string | null;
          empresa?: string | null;
          enviado_at?: string | null;
          erro_envio?: string | null;
          historico_respostas?: NonNullable<Json>;
          intencao?: string | null;
          lead_criado_em?: string | null;
          lead_id?: string;
          lead_source?: string | null;
          motivo_exclusao?: string | null;
          motivo_perda?: string | null;
          nome?: string | null;
          onda?: number | null;
          primeiro_nome?: string | null;
          respondido_at?: string | null;
          resposta?: string | null;
          resposta_texto?: string | null;
          sobrenome?: string | null;
          status?: string | null;
          status_envio?: string | null;
          telefone_e164?: string | null;
          wamid?: string | null;
        };
        Relationships: [];
      };
      loss_reasons: {
        Row: {
          created_at: string;
          id: string;
          is_system: boolean;
          name: string;
          org_id: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          is_system?: boolean;
          name: string;
          org_id: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          is_system?: boolean;
          name?: string;
          org_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'loss_reasons_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      meeting_reminder_log: {
        Row: {
          channel: string;
          detail: string | null;
          id: string;
          lead_id: string;
          meeting_starts_at: string;
          org_id: string;
          reminder_step_id: string;
          sent_at: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          channel: string;
          detail?: string | null;
          id?: string;
          lead_id: string;
          meeting_starts_at: string;
          org_id: string;
          reminder_step_id: string;
          sent_at?: string;
          status?: string;
        };
        Update: {
          channel?: string;
          detail?: string | null;
          id?: string;
          lead_id?: string;
          meeting_starts_at?: string;
          org_id?: string;
          reminder_step_id?: string;
          sent_at?: string;
          status?: string;
        };
        Relationships: [];
      };
      meeting_requests: {
        Row: {
          closer_id: string;
          conversation_id: string | null;
          created_at: string;
          erro: string | null;
          estado: string;
          execution_id: string | null;
          google_event_id: string | null;
          html_link: string | null;
          id: string;
          interaction_id: string | null;
          lead_id: string;
          meet_link: string | null;
          org_id: string;
          origem: string;
          slot_end: string | null;
          slot_start: string | null;
          updated_at: string;
          versao: number;
        };
        ComputedFields: never;
        Insert: {
          closer_id: string;
          conversation_id?: string | null;
          created_at?: string;
          erro?: string | null;
          estado?: string;
          execution_id?: string | null;
          google_event_id?: string | null;
          html_link?: string | null;
          id?: string;
          interaction_id?: string | null;
          lead_id: string;
          meet_link?: string | null;
          org_id: string;
          origem?: string;
          slot_end?: string | null;
          slot_start?: string | null;
          updated_at?: string;
          versao?: number;
        };
        Update: {
          closer_id?: string;
          conversation_id?: string | null;
          created_at?: string;
          erro?: string | null;
          estado?: string;
          execution_id?: string | null;
          google_event_id?: string | null;
          html_link?: string | null;
          id?: string;
          interaction_id?: string | null;
          lead_id?: string;
          meet_link?: string | null;
          org_id?: string;
          origem?: string;
          slot_end?: string | null;
          slot_start?: string | null;
          updated_at?: string;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'meeting_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meeting_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meeting_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meeting_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'meeting_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'meeting_requests_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'meeting_requests_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      meeting_webhook_dispatch_log: {
        Row: {
          created_at: string;
          detail: string | null;
          id: string;
          lead_id: string;
          meeting_starts_at: string;
          momento: string;
          org_id: string;
          payload: Json | null;
          status: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          lead_id: string;
          meeting_starts_at: string;
          momento: string;
          org_id: string;
          payload?: Json | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          detail?: string | null;
          id?: string;
          lead_id?: string;
          meeting_starts_at?: string;
          momento?: string;
          org_id?: string;
          payload?: Json | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'meeting_webhook_dispatch_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      mensagens_status: {
        Row: {
          categoria_cobranca: string | null;
          criado_em: string;
          display_phone_number: string | null;
          erro_codigo: number | null;
          erro_titulo: string | null;
          id: number;
          ocorrido_em: string | null;
          phone_number_id: string | null;
          status: string;
          telefone: string | null;
          wamid: string;
        };
        ComputedFields: never;
        Insert: {
          categoria_cobranca?: string | null;
          criado_em?: string;
          display_phone_number?: string | null;
          erro_codigo?: number | null;
          erro_titulo?: string | null;
          id?: number;
          ocorrido_em?: string | null;
          phone_number_id?: string | null;
          status: string;
          telefone?: string | null;
          wamid: string;
        };
        Update: {
          categoria_cobranca?: string | null;
          criado_em?: string;
          display_phone_number?: string | null;
          erro_codigo?: number | null;
          erro_titulo?: string | null;
          id?: number;
          ocorrido_em?: string | null;
          phone_number_id?: string | null;
          status?: string;
          telefone?: string | null;
          wamid?: string;
        };
        Relationships: [];
      };
      message_templates: {
        Row: {
          body: string;
          channel: Database['public']['Enums']['channel_type'];
          created_at: string;
          created_by: string | null;
          id: string;
          is_system: boolean;
          name: string;
          org_id: string;
          subject: string | null;
          updated_at: string;
          variables_used: string[] | null;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          channel: Database['public']['Enums']['channel_type'];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_system?: boolean;
          name: string;
          org_id: string;
          subject?: string | null;
          updated_at?: string;
          variables_used?: string[] | null;
        };
        Update: {
          body?: string;
          channel?: Database['public']['Enums']['channel_type'];
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_system?: boolean;
          name?: string;
          org_id?: string;
          subject?: string | null;
          updated_at?: string;
          variables_used?: string[] | null;
        };
        Relationships: [
          {
            foreignKeyName: 'message_templates_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      no_show_disparos: {
        Row: {
          criado_em: string;
          enviado_2_at: string | null;
          enviado_at: string | null;
          erro: string | null;
          id: number;
          lead_id: string;
          ligacao_enviada_at: string | null;
          ligacao_resultado: string | null;
          ligacao_tentativas: number;
          meeting_starts_at: string;
          nome: string | null;
          novo_event_id: string | null;
          remarcado_para: string | null;
          respondeu_at: string | null;
          resposta: string | null;
          status_entrega: string | null;
          telefone: string | null;
          wamid: string | null;
          wamid_2: string | null;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          enviado_2_at?: string | null;
          enviado_at?: string | null;
          erro?: string | null;
          id?: number;
          lead_id: string;
          ligacao_enviada_at?: string | null;
          ligacao_resultado?: string | null;
          ligacao_tentativas?: number;
          meeting_starts_at: string;
          nome?: string | null;
          novo_event_id?: string | null;
          remarcado_para?: string | null;
          respondeu_at?: string | null;
          resposta?: string | null;
          status_entrega?: string | null;
          telefone?: string | null;
          wamid?: string | null;
          wamid_2?: string | null;
        };
        Update: {
          criado_em?: string;
          enviado_2_at?: string | null;
          enviado_at?: string | null;
          erro?: string | null;
          id?: number;
          lead_id?: string;
          ligacao_enviada_at?: string | null;
          ligacao_resultado?: string | null;
          ligacao_tentativas?: number;
          meeting_starts_at?: string;
          nome?: string | null;
          novo_event_id?: string | null;
          remarcado_para?: string | null;
          respondeu_at?: string | null;
          resposta?: string | null;
          status_entrega?: string | null;
          telefone?: string | null;
          wamid?: string | null;
          wamid_2?: string | null;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          body: string | null;
          created_at: string;
          id: string;
          metadata: NonNullable<Json>;
          org_id: string;
          read_at: string | null;
          resource_id: string | null;
          resource_type: string | null;
          title: string;
          type: Database['public']['Enums']['notification_type'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string | null;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          org_id: string;
          read_at?: string | null;
          resource_id?: string | null;
          resource_type?: string | null;
          title: string;
          type: Database['public']['Enums']['notification_type'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          body?: string | null;
          created_at?: string;
          id?: string;
          metadata?: NonNullable<Json>;
          org_id?: string;
          read_at?: string | null;
          resource_id?: string | null;
          resource_type?: string | null;
          title?: string;
          type?: Database['public']['Enums']['notification_type'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'notifications_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      numero_qualidade: {
        Row: {
          criado_em: string;
          de: string | null;
          detalhe: Json | null;
          evento: string;
          id: number;
          para: string | null;
          phone_number: string | null;
        };
        ComputedFields: never;
        Insert: {
          criado_em?: string;
          de?: string | null;
          detalhe?: Json | null;
          evento: string;
          id?: number;
          para?: string | null;
          phone_number?: string | null;
        };
        Update: {
          criado_em?: string;
          de?: string | null;
          detalhe?: Json | null;
          evento?: string;
          id?: number;
          para?: string | null;
          phone_number?: string | null;
        };
        Relationships: [];
      };
      organization_call_settings: {
        Row: {
          calls_enabled: boolean;
          created_at: string;
          daily_call_target: number;
          default_call_type: Database['public']['Enums']['call_type'];
          dialer_daily_limit_per_lead: number;
          dialer_simultaneous_phones: number;
          id: string;
          org_id: string;
          significant_threshold_seconds: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          calls_enabled?: boolean;
          created_at?: string;
          daily_call_target?: number;
          default_call_type?: Database['public']['Enums']['call_type'];
          dialer_daily_limit_per_lead?: number;
          dialer_simultaneous_phones?: number;
          id?: string;
          org_id: string;
          significant_threshold_seconds?: number;
          updated_at?: string;
        };
        Update: {
          calls_enabled?: boolean;
          created_at?: string;
          daily_call_target?: number;
          default_call_type?: Database['public']['Enums']['call_type'];
          dialer_daily_limit_per_lead?: number;
          dialer_simultaneous_phones?: number;
          id?: string;
          org_id?: string;
          significant_threshold_seconds?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_call_settings_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organization_members: {
        Row: {
          accepted_at: string | null;
          created_at: string;
          id: string;
          invited_at: string;
          invited_expires_at: string | null;
          org_id: string;
          role: Database['public']['Enums']['member_role'];
          status: Database['public']['Enums']['member_status'];
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          created_at?: string;
          id?: string;
          invited_at?: string;
          invited_expires_at?: string | null;
          org_id: string;
          role?: Database['public']['Enums']['member_role'];
          status?: Database['public']['Enums']['member_status'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string;
          id?: string;
          invited_at?: string;
          invited_expires_at?: string | null;
          org_id?: string;
          role?: Database['public']['Enums']['member_role'];
          status?: Database['public']['Enums']['member_status'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_members_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      organizations: {
        Row: {
          abm_enabled: boolean;
          abm_group_field: string;
          created_at: string;
          id: string;
          lead_visibility_mode: string;
          logo_url: string | null;
          member_limit_override: number | null;
          name: string;
          onboarding_step: number | null;
          owner_id: string;
          slug: string;
          stripe_customer_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          abm_enabled?: boolean;
          abm_group_field?: string;
          created_at?: string;
          id?: string;
          lead_visibility_mode?: string;
          logo_url?: string | null;
          member_limit_override?: number | null;
          name: string;
          onboarding_step?: number | null;
          owner_id: string;
          slug: string;
          stripe_customer_id?: string | null;
          updated_at?: string;
        };
        Update: {
          abm_enabled?: boolean;
          abm_group_field?: string;
          created_at?: string;
          id?: string;
          lead_visibility_mode?: string;
          logo_url?: string | null;
          member_limit_override?: number | null;
          name?: string;
          onboarding_step?: number | null;
          owner_id?: string;
          slug?: string;
          stripe_customer_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      phone_blacklist: {
        Row: {
          created_at: string;
          id: string;
          org_id: string;
          phone_pattern: string;
          reason: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          org_id: string;
          phone_pattern: string;
          reason?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          org_id?: string;
          phone_pattern?: string;
          reason?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'phone_blacklist_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      plans: {
        Row: {
          active: boolean;
          additional_user_price_cents: number;
          created_at: string;
          features: NonNullable<Json>;
          id: string;
          included_users: number;
          max_ai_per_day: number;
          max_leads: number;
          max_whatsapp_per_month: number;
          name: string;
          price_cents: number;
          slug: string;
          stripe_price_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          additional_user_price_cents: number;
          created_at?: string;
          features?: NonNullable<Json>;
          id?: string;
          included_users?: number;
          max_ai_per_day: number;
          max_leads: number;
          max_whatsapp_per_month: number;
          name: string;
          price_cents: number;
          slug: string;
          stripe_price_id?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          additional_user_price_cents?: number;
          created_at?: string;
          features?: NonNullable<Json>;
          id?: string;
          included_users?: number;
          max_ai_per_day?: number;
          max_leads?: number;
          max_whatsapp_per_month?: number;
          name?: string;
          price_cents?: number;
          slug?: string;
          stripe_price_id?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      provider_events: {
        Row: {
          event_id: string;
          event_type: string | null;
          id: string;
          org_id: string | null;
          payload: Json | null;
          processed_at: string;
          provider: string;
        };
        ComputedFields: never;
        Insert: {
          event_id: string;
          event_type?: string | null;
          id?: string;
          org_id?: string | null;
          payload?: Json | null;
          processed_at?: string;
          provider: string;
        };
        Update: {
          event_id?: string;
          event_type?: string | null;
          id?: string;
          org_id?: string | null;
          payload?: Json | null;
          processed_at?: string;
          provider?: string;
        };
        Relationships: [];
      };
      reminder_source_context: {
        Row: {
          context: string;
          lead_source: string;
          org_id: string;
        };
        ComputedFields: never;
        Insert: {
          context: string;
          lead_source: string;
          org_id: string;
        };
        Update: {
          context?: string;
          lead_source?: string;
          org_id?: string;
        };
        Relationships: [];
      };
      reminder_steps: {
        Row: {
          active: boolean;
          anchor: string;
          channel: string;
          context: string;
          created_at: string;
          id: string;
          message_template_id: string | null;
          offset_minutes: number;
          org_id: string;
          step_order: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          anchor?: string;
          channel: string;
          context: string;
          created_at?: string;
          id?: string;
          message_template_id?: string | null;
          offset_minutes?: number;
          org_id: string;
          step_order: number;
        };
        Update: {
          active?: boolean;
          anchor?: string;
          channel?: string;
          context?: string;
          created_at?: string;
          id?: string;
          message_template_id?: string | null;
          offset_minutes?: number;
          org_id?: string;
          step_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'reminder_steps_message_template_id_fkey';
            columns: ['message_template_id'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['id'];
          },
        ];
      };
      scheduled_activities: {
        Row: {
          calendar_event_id: string | null;
          call_provider: string | null;
          channel: Database['public']['Enums']['channel_type'];
          completed_at: string | null;
          contact_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          lead_id: string;
          notes: string | null;
          org_id: string;
          overdue_reminder_sent_at: string | null;
          reminder_sent_at: string | null;
          scheduled_at: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          calendar_event_id?: string | null;
          call_provider?: string | null;
          channel: Database['public']['Enums']['channel_type'];
          completed_at?: string | null;
          contact_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          lead_id: string;
          notes?: string | null;
          org_id: string;
          overdue_reminder_sent_at?: string | null;
          reminder_sent_at?: string | null;
          scheduled_at: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          calendar_event_id?: string | null;
          call_provider?: string | null;
          channel?: Database['public']['Enums']['channel_type'];
          completed_at?: string | null;
          contact_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          lead_id?: string;
          notes?: string | null;
          org_id?: string;
          overdue_reminder_sent_at?: string | null;
          reminder_sent_at?: string | null;
          scheduled_at?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'scheduled_activities_contact_id_fkey';
            columns: ['contact_id'];
            isOneToOne: false;
            referencedRelation: 'lead_contacts';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_activities_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_activities_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_activities_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'scheduled_activities_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'scheduled_activities_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'scheduled_activities_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'scheduled_activities_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      segmento_aliases: {
        Row: {
          alias: string;
          created_at: string | null;
          org_id: string;
          segmento: string;
        };
        ComputedFields: never;
        Insert: {
          alias: string;
          created_at?: string | null;
          org_id: string;
          segmento: string;
        };
        Update: {
          alias?: string;
          created_at?: string | null;
          org_id?: string;
          segmento?: string;
        };
        Relationships: [];
      };
      segmento_normalization_log: {
        Row: {
          created_at: string | null;
          fonte: string | null;
          id: number;
          lead_id: string | null;
          org_id: string | null;
          valor_final: string | null;
          valor_original: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string | null;
          fonte?: string | null;
          id?: number;
          lead_id?: string | null;
          org_id?: string | null;
          valor_final?: string | null;
          valor_original?: string | null;
        };
        Update: {
          created_at?: string | null;
          fonte?: string | null;
          id?: number;
          lead_id?: string | null;
          org_id?: string | null;
          valor_final?: string | null;
          valor_original?: string | null;
        };
        Relationships: [];
      };
      send_events: {
        Row: {
          created_at: string;
          detail: NonNullable<Json>;
          id: string;
          kind: string;
          org_id: string;
          outbox_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          kind: string;
          org_id: string;
          outbox_id: string;
        };
        Update: {
          created_at?: string;
          detail?: NonNullable<Json>;
          id?: string;
          kind?: string;
          org_id?: string;
          outbox_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'send_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'send_events_outbox_id_fkey';
            columns: ['outbox_id'];
            isOneToOne: false;
            referencedRelation: 'send_outbox';
            referencedColumns: ['id'];
          },
        ];
      };
      send_outbox: {
        Row: {
          attempts: number;
          channel: string;
          command: NonNullable<Json>;
          contact_identity: string;
          created_at: string;
          external_id: string | null;
          id: string;
          idempotency_key: string;
          last_error: string | null;
          lead_id: string;
          lease_expires_at: string | null;
          lease_owner: string | null;
          org_id: string;
          provider: string;
          status: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          channel: string;
          command: NonNullable<Json>;
          contact_identity: string;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          idempotency_key: string;
          last_error?: string | null;
          lead_id: string;
          lease_expires_at?: string | null;
          lease_owner?: string | null;
          org_id: string;
          provider: string;
          status?: string;
          updated_at?: string;
          version?: number;
        };
        Update: {
          attempts?: number;
          channel?: string;
          command?: NonNullable<Json>;
          contact_identity?: string;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          idempotency_key?: string;
          last_error?: string | null;
          lead_id?: string;
          lease_expires_at?: string | null;
          lease_owner?: string | null;
          org_id?: string;
          provider?: string;
          status?: string;
          updated_at?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'send_outbox_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'send_outbox_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'send_outbox_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'send_outbox_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'send_outbox_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'send_outbox_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'send_outbox_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      standard_field_settings: {
        Row: {
          created_at: string;
          field_key: string;
          id: string;
          is_required_lost: boolean;
          is_required_meeting: boolean;
          is_required_won: boolean;
          is_visible: boolean;
          options: Json | null;
          org_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          field_key: string;
          id?: string;
          is_required_lost?: boolean;
          is_required_meeting?: boolean;
          is_required_won?: boolean;
          is_visible?: boolean;
          options?: Json | null;
          org_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          field_key?: string;
          id?: string;
          is_required_lost?: boolean;
          is_required_meeting?: boolean;
          is_required_won?: boolean;
          is_visible?: boolean;
          options?: Json | null;
          org_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'standard_field_settings_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      stg_recovery_quentes_20260918: {
        Row: {
          cargo: string | null;
          cnpj: string | null;
          email: string | null;
          empresa: string | null;
          faturamento: string | null;
          first_name: string | null;
          id_legado: number;
          last_name: string | null;
          lead_id: string | null;
          notes: string | null;
          sdr: string | null;
          segmento: string | null;
          telefone: string | null;
        };
        ComputedFields: never;
        Insert: {
          cargo?: string | null;
          cnpj?: string | null;
          email?: string | null;
          empresa?: string | null;
          faturamento?: string | null;
          first_name?: string | null;
          id_legado: number;
          last_name?: string | null;
          lead_id?: string | null;
          notes?: string | null;
          sdr?: string | null;
          segmento?: string | null;
          telefone?: string | null;
        };
        Update: {
          cargo?: string | null;
          cnpj?: string | null;
          email?: string | null;
          empresa?: string | null;
          faturamento?: string | null;
          first_name?: string | null;
          id_legado?: number;
          last_name?: string | null;
          lead_id?: string | null;
          notes?: string | null;
          sdr?: string | null;
          segmento?: string | null;
          telefone?: string | null;
        };
        Relationships: [];
      };
      stripe_events: {
        Row: {
          id: string;
          payload: Json | null;
          processed_at: string;
          type: string | null;
        };
        ComputedFields: never;
        Insert: {
          id: string;
          payload?: Json | null;
          processed_at?: string;
          type?: string | null;
        };
        Update: {
          id?: string;
          payload?: Json | null;
          processed_at?: string;
          type?: string | null;
        };
        Relationships: [];
      };
      subscriptions: {
        Row: {
          created_at: string;
          current_period_end: string;
          current_period_start: string;
          id: string;
          org_id: string;
          plan_id: string;
          status: Database['public']['Enums']['subscription_status'];
          stripe_subscription_id: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          current_period_end?: string;
          current_period_start?: string;
          id?: string;
          org_id: string;
          plan_id: string;
          status?: Database['public']['Enums']['subscription_status'];
          stripe_subscription_id?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          current_period_end?: string;
          current_period_start?: string;
          id?: string;
          org_id?: string;
          plan_id?: string;
          status?: Database['public']['Enums']['subscription_status'];
          stripe_subscription_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'subscriptions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'subscriptions_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'plans';
            referencedColumns: ['id'];
          },
        ];
      };
      uptime_checks: {
        Row: {
          alert_detail: Json | null;
          alert_kind: string | null;
          attempts: number;
          checked_at: string;
          error: string | null;
          id: number;
          latency_ms: number | null;
          monitor_id: string;
          ok: boolean;
          status_code: number | null;
        };
        ComputedFields: never;
        Insert: {
          alert_detail?: Json | null;
          alert_kind?: string | null;
          attempts?: number;
          checked_at?: string;
          error?: string | null;
          id?: never;
          latency_ms?: number | null;
          monitor_id: string;
          ok: boolean;
          status_code?: number | null;
        };
        Update: {
          alert_detail?: Json | null;
          alert_kind?: string | null;
          attempts?: number;
          checked_at?: string;
          error?: string | null;
          id?: never;
          latency_ms?: number | null;
          monitor_id?: string;
          ok?: boolean;
          status_code?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'uptime_checks_monitor_id_fkey';
            columns: ['monitor_id'];
            isOneToOne: false;
            referencedRelation: 'uptime_monitors';
            referencedColumns: ['id'];
          },
        ];
      };
      uptime_monitors: {
        Row: {
          alert_emails: string[] | null;
          consecutive_failures: number;
          created_at: string;
          down_since: string | null;
          enabled: boolean;
          expect_body_like: string | null;
          failure_threshold: number;
          id: string;
          is_down: boolean;
          last_alert_at: string | null;
          last_alert_kind: string | null;
          last_checked_at: string | null;
          last_error: string | null;
          last_ok_at: string | null;
          last_status_code: number | null;
          name: string;
          notify_org_id: string | null;
          remind_every: string;
          retry_delay_seconds: number;
          timeout_ms: number;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          alert_emails?: string[] | null;
          consecutive_failures?: number;
          created_at?: string;
          down_since?: string | null;
          enabled?: boolean;
          expect_body_like?: string | null;
          failure_threshold?: number;
          id?: string;
          is_down?: boolean;
          last_alert_at?: string | null;
          last_alert_kind?: string | null;
          last_checked_at?: string | null;
          last_error?: string | null;
          last_ok_at?: string | null;
          last_status_code?: number | null;
          name: string;
          notify_org_id?: string | null;
          remind_every?: string;
          retry_delay_seconds?: number;
          timeout_ms?: number;
          updated_at?: string;
          url: string;
        };
        Update: {
          alert_emails?: string[] | null;
          consecutive_failures?: number;
          created_at?: string;
          down_since?: string | null;
          enabled?: boolean;
          expect_body_like?: string | null;
          failure_threshold?: number;
          id?: string;
          is_down?: boolean;
          last_alert_at?: string | null;
          last_alert_kind?: string | null;
          last_checked_at?: string | null;
          last_error?: string | null;
          last_ok_at?: string | null;
          last_status_code?: number | null;
          name?: string;
          notify_org_id?: string | null;
          remind_every?: string;
          retry_delay_seconds?: number;
          timeout_ms?: number;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'uptime_monitors_notify_org_id_fkey';
            columns: ['notify_org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      webhook_endpoints: {
        Row: {
          created_at: string;
          created_by: string | null;
          events: string[];
          id: string;
          is_active: boolean;
          org_id: string;
          secret: string | null;
          updated_at: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          events?: string[];
          id?: string;
          is_active?: boolean;
          org_id: string;
          secret?: string | null;
          updated_at?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          events?: string[];
          id?: string;
          is_active?: boolean;
          org_id?: string;
          secret?: string | null;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'webhook_endpoints_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      webhook_events: {
        Row: {
          event_id: string;
          event_type: string;
          id: string;
          last_error: string | null;
          org_id: string | null;
          payload: Json | null;
          processed_at: string | null;
          provider: string;
          retry_count: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          event_id: string;
          event_type: string;
          id?: string;
          last_error?: string | null;
          org_id?: string | null;
          payload?: Json | null;
          processed_at?: string | null;
          provider: string;
          retry_count?: number;
          status?: string;
        };
        Update: {
          event_id?: string;
          event_type?: string;
          id?: string;
          last_error?: string | null;
          org_id?: string | null;
          payload?: Json | null;
          processed_at?: string | null;
          provider?: string;
          retry_count?: number;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'webhook_events_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_call_sessions: {
        Row: {
          created_at: string;
          id: string;
          org_id: string;
          paired_at: string | null;
          phone_number: string | null;
          service_session_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          org_id: string;
          paired_at?: string | null;
          phone_number?: string | null;
          service_session_id: string;
          status?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          org_id?: string;
          paired_at?: string | null;
          phone_number?: string | null;
          service_session_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_call_sessions_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_connections: {
        Row: {
          access_token_encrypted: string;
          business_account_id: string;
          created_at: string;
          id: string;
          org_id: string;
          phone_number_id: string;
          status: Database['public']['Enums']['connection_status'];
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          access_token_encrypted: string;
          business_account_id: string;
          created_at?: string;
          id?: string;
          org_id: string;
          phone_number_id: string;
          status?: Database['public']['Enums']['connection_status'];
          updated_at?: string;
        };
        Update: {
          access_token_encrypted?: string;
          business_account_id?: string;
          created_at?: string;
          id?: string;
          org_id?: string;
          phone_number_id?: string;
          status?: Database['public']['Enums']['connection_status'];
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_connections_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: true;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_credits: {
        Row: {
          id: string;
          org_id: string;
          overage_count: number;
          period: string;
          plan_credits: number;
          used_credits: number;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          org_id: string;
          overage_count?: number;
          period: string;
          plan_credits?: number;
          used_credits?: number;
        };
        Update: {
          id?: string;
          org_id?: string;
          overage_count?: number;
          period?: string;
          plan_credits?: number;
          used_credits?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_credits_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_instances: {
        Row: {
          auto_send_consecutive_failures: number;
          auto_send_daily_limit: number;
          auto_send_limit_changed_on: string | null;
          auto_send_next_at: string | null;
          auto_send_pause_reason: string | null;
          auto_send_paused_at: string | null;
          created_at: string;
          health_ack_restrictions: number;
          health_ack_trusted_reports: number;
          health_ack_window_date: string | null;
          health_evaluated_at: string | null;
          health_new_contacts_daily_cap: number;
          health_pause_reason: string | null;
          health_ramp_changed_on: string | null;
          health_ramp_freeze_reason: string | null;
          health_ramp_frozen_at: string | null;
          health_ramp_stage: number;
          health_recovered_at: string | null;
          health_state: string;
          health_state_changed_at: string | null;
          health_total_daily_cap: number;
          id: string;
          instance_name: string;
          last_error: string | null;
          last_seen_at: string | null;
          last_status_payload: Json | null;
          next_reconnect_at: string | null;
          org_id: string;
          phone: string | null;
          qr_base64: string | null;
          reconnect_attempts: number;
          status: string;
          updated_at: string;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          auto_send_consecutive_failures?: number;
          auto_send_daily_limit?: number;
          auto_send_limit_changed_on?: string | null;
          auto_send_next_at?: string | null;
          auto_send_pause_reason?: string | null;
          auto_send_paused_at?: string | null;
          created_at?: string;
          health_ack_restrictions?: number;
          health_ack_trusted_reports?: number;
          health_ack_window_date?: string | null;
          health_evaluated_at?: string | null;
          health_new_contacts_daily_cap?: number;
          health_pause_reason?: string | null;
          health_ramp_changed_on?: string | null;
          health_ramp_freeze_reason?: string | null;
          health_ramp_frozen_at?: string | null;
          health_ramp_stage?: number;
          health_recovered_at?: string | null;
          health_state?: string;
          health_state_changed_at?: string | null;
          health_total_daily_cap?: number;
          id?: string;
          instance_name: string;
          last_error?: string | null;
          last_seen_at?: string | null;
          last_status_payload?: Json | null;
          next_reconnect_at?: string | null;
          org_id: string;
          phone?: string | null;
          qr_base64?: string | null;
          reconnect_attempts?: number;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          auto_send_consecutive_failures?: number;
          auto_send_daily_limit?: number;
          auto_send_limit_changed_on?: string | null;
          auto_send_next_at?: string | null;
          auto_send_pause_reason?: string | null;
          auto_send_paused_at?: string | null;
          created_at?: string;
          health_ack_restrictions?: number;
          health_ack_trusted_reports?: number;
          health_ack_window_date?: string | null;
          health_evaluated_at?: string | null;
          health_new_contacts_daily_cap?: number;
          health_pause_reason?: string | null;
          health_ramp_changed_on?: string | null;
          health_ramp_freeze_reason?: string | null;
          health_ramp_frozen_at?: string | null;
          health_ramp_stage?: number;
          health_recovered_at?: string | null;
          health_state?: string;
          health_state_changed_at?: string | null;
          health_total_daily_cap?: number;
          id?: string;
          instance_name?: string;
          last_error?: string | null;
          last_seen_at?: string | null;
          last_status_payload?: Json | null;
          next_reconnect_at?: string | null;
          org_id?: string;
          phone?: string | null;
          qr_base64?: string | null;
          reconnect_attempts?: number;
          status?: string;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_instances_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_number_health_recoveries: {
        Row: {
          actor_user_id: string;
          blocked_at: string;
          created_at: string;
          id: string;
          idempotency_token: string;
          instance_id: string;
          new_contacts_cap: number;
          new_state: string;
          note: string;
          org_id: string;
          pause_reason: string | null;
          previous_state: string;
          ramp_stage: number;
          recovered_at: string;
          total_cap: number;
        };
        ComputedFields: never;
        Insert: {
          actor_user_id: string;
          blocked_at: string;
          created_at?: string;
          id?: string;
          idempotency_token: string;
          instance_id: string;
          new_contacts_cap: number;
          new_state: string;
          note: string;
          org_id: string;
          pause_reason?: string | null;
          previous_state: string;
          ramp_stage: number;
          recovered_at: string;
          total_cap: number;
        };
        Update: {
          actor_user_id?: string;
          blocked_at?: string;
          created_at?: string;
          id?: string;
          idempotency_token?: string;
          instance_id?: string;
          new_contacts_cap?: number;
          new_state?: string;
          note?: string;
          org_id?: string;
          pause_reason?: string | null;
          previous_state?: string;
          ramp_stage?: number;
          recovered_at?: string;
          total_cap?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_number_health_recoveries_instance_id_fkey';
            columns: ['instance_id'];
            isOneToOne: false;
            referencedRelation: 'whatsapp_instances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_number_health_recoveries_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_number_health_windows: {
        Row: {
          created_at: string;
          failures: number | null;
          id: string;
          instance_id: string;
          org_id: string;
          replies_received: number | null;
          restriction_events: number | null;
          sent_new_contacts: number;
          sent_to_respondents: number;
          trusted_reports: number | null;
          updated_at: string;
          window_date: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          failures?: number | null;
          id?: string;
          instance_id: string;
          org_id: string;
          replies_received?: number | null;
          restriction_events?: number | null;
          sent_new_contacts?: number;
          sent_to_respondents?: number;
          trusted_reports?: number | null;
          updated_at?: string;
          window_date: string;
        };
        Update: {
          created_at?: string;
          failures?: number | null;
          id?: string;
          instance_id?: string;
          org_id?: string;
          replies_received?: number | null;
          restriction_events?: number | null;
          sent_new_contacts?: number;
          sent_to_respondents?: number;
          trusted_reports?: number | null;
          updated_at?: string;
          window_date?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_number_health_windows_instance_id_fkey';
            columns: ['instance_id'];
            isOneToOne: false;
            referencedRelation: 'whatsapp_instances';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_number_health_windows_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      whatsapp_pending_recordings: {
        Row: {
          created_at: string;
          recording_url: string;
          service_call_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          recording_url: string;
          service_call_id: string;
        };
        Update: {
          created_at?: string;
          recording_url?: string;
          service_call_id?: string;
        };
        Relationships: [];
      };
      whatsapp_send_queue: {
        Row: {
          attempts: number;
          cadence_id: string;
          claimed_at: string | null;
          counts_toward_limit: boolean;
          created_at: string;
          enrollment_id: string;
          external_id: string | null;
          id: string;
          interaction_id: string | null;
          lead_id: string;
          org_id: string;
          reason: string | null;
          sender_user_id: string;
          sent_at: string | null;
          status: string;
          step_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          cadence_id: string;
          claimed_at?: string | null;
          counts_toward_limit?: boolean;
          created_at?: string;
          enrollment_id: string;
          external_id?: string | null;
          id?: string;
          interaction_id?: string | null;
          lead_id: string;
          org_id: string;
          reason?: string | null;
          sender_user_id: string;
          sent_at?: string | null;
          status?: string;
          step_id: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          cadence_id?: string;
          claimed_at?: string | null;
          counts_toward_limit?: boolean;
          created_at?: string;
          enrollment_id?: string;
          external_id?: string | null;
          id?: string;
          interaction_id?: string | null;
          lead_id?: string;
          org_id?: string;
          reason?: string | null;
          sender_user_id?: string;
          sent_at?: string | null;
          status?: string;
          step_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'whatsapp_send_queue_cadence_id_fkey';
            columns: ['cadence_id'];
            isOneToOne: false;
            referencedRelation: 'cadences';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_enrollment_id_fkey';
            columns: ['enrollment_id'];
            isOneToOne: false;
            referencedRelation: 'cadence_enrollments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_interaction_id_fkey';
            columns: ['interaction_id'];
            isOneToOne: false;
            referencedRelation: 'interactions';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'whatsapp_send_queue_step_id_fkey';
            columns: ['step_id'];
            isOneToOne: false;
            referencedRelation: 'cadence_steps';
            referencedColumns: ['id'];
          },
        ];
      };
      worker_run_state: {
        Row: {
          job_name: string;
          last_run_at: string | null;
          last_status: string | null;
          last_success_at: string | null;
          metadata: NonNullable<Json>;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          job_name: string;
          last_run_at?: string | null;
          last_status?: string | null;
          last_success_at?: string | null;
          metadata?: NonNullable<Json>;
          updated_at?: string;
        };
        Update: {
          job_name?: string;
          last_run_at?: string | null;
          last_status?: string | null;
          last_success_at?: string | null;
          metadata?: NonNullable<Json>;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      call_transcription_engine_daily: {
        Row: {
          attempted: number | null;
          completed: number | null;
          day: string | null;
          duration_mismatches: number | null;
          empty_transcripts: number | null;
          failed: number | null;
          failure_rate: number | null;
          latency_ms_p50: number | null;
          latency_ms_p95: number | null;
          needs_review: number | null;
          org_id: string | null;
          qualification_cost_usd: number | null;
          skipped: number | null;
          transcript_cost_usd: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'call_transcripts_v2_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      crm_auto_update_shadow_agreement_daily: {
        Row: {
          agreed: number | null;
          agreement_rate: number | null;
          applied_live: number | null;
          compared: number | null;
          day: string | null;
          diverged: number | null;
          group_agreement_rate: number | null;
          logged: number | null;
          next_activity_agreement_rate: number | null;
          org_id: string | null;
          pending_sdr: number | null;
          skipped: number | null;
          skipped_already_dispositioned: number | null;
          skipped_low_confidence: number | null;
          skipped_needs_review: number | null;
          skipped_no_lead: number | null;
          skipped_opt_out_requested: number | null;
          skipped_unmapped_outcome: number | null;
          would_apply: number | null;
          would_apply_agreement_rate: number | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'crm_auto_update_shadow_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      crm_auto_update_shadow_comparison: {
        Row: {
          ai_confidence: number | null;
          ai_outcome: string | null;
          auto_applied: boolean | null;
          auto_applied_at: string | null;
          call_id: string | null;
          call_started_at: string | null;
          decided_at: string | null;
          disposition_comparison: string | null;
          group_comparison: string | null;
          lead_id: string | null;
          lead_status_now: string | null;
          legacy_ai_applied: boolean | null;
          log_id: string | null;
          mode: string | null;
          next_activity_comparison: string | null;
          org_id: string | null;
          proposed_disposition: string | null;
          proposed_group: string | null;
          proposed_lead_status: string | null;
          proposed_next_activity: string | null;
          qualification_id: string | null;
          rules_version: string | null;
          sdr_disposition: string | null;
          sdr_disposition_at_decision: string | null;
          sdr_group: string | null;
          sdr_scheduled_callback: boolean | null;
          skip_reason: string | null;
          verdict: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'crm_auto_update_shadow_log_call_id_fkey';
            columns: ['call_id'];
            isOneToOne: true;
            referencedRelation: 'calls';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'leads_no_active_enrollment';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_leads_cadence_limbo';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_meeting_webhook_candidates';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'v_reminders_due';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_lead_id_fkey';
            columns: ['lead_id'];
            isOneToOne: false;
            referencedRelation: 'vw_callface_reciclagem';
            referencedColumns: ['lead_id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'crm_auto_update_shadow_log_qualification_id_fkey';
            columns: ['qualification_id'];
            isOneToOne: false;
            referencedRelation: 'call_qualifications';
            referencedColumns: ['id'];
          },
        ];
      };
      leads_no_active_enrollment: {
        Row: {
          archived_at: string | null;
          assigned_to: string | null;
          canal: string | null;
          closer_id: string | null;
          cnae: string | null;
          cnpj: string | null;
          contacted_at: string | null;
          created_at: string | null;
          created_by: string | null;
          custom_field_values: Json | null;
          deleted_at: string | null;
          email: string | null;
          email_bounced_at: string | null;
          emails: Json | null;
          endereco: Json | null;
          engagement_score: number | null;
          enriched_at: string | null;
          enrichment_status: Database['public']['Enums']['enrichment_status'] | null;
          faturamento_estimado: number | null;
          first_name: string | null;
          fit_score: number | null;
          id: string | null;
          import_id: string | null;
          instagram: string | null;
          is_inbound: boolean | null;
          job_title: string | null;
          last_name: string | null;
          lead_source: string | null;
          linkedin: string | null;
          lost_at: string | null;
          meeting_scheduled_at: string | null;
          nome_fantasia: string | null;
          notes: string | null;
          org_id: string | null;
          phones: Json | null;
          porte: string | null;
          qualified_at: string | null;
          razao_social: string | null;
          segmento: string | null;
          situacao_cadastral: string | null;
          socios: Json | null;
          source_id: string | null;
          status: Database['public']['Enums']['lead_status'] | null;
          telefone: string | null;
          updated_at: string | null;
          website: string | null;
          won_at: string | null;
          won_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          assigned_to?: string | null;
          canal?: string | null;
          closer_id?: string | null;
          cnae?: string | null;
          cnpj?: string | null;
          contacted_at?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          custom_field_values?: Json | null;
          deleted_at?: string | null;
          email?: string | null;
          email_bounced_at?: string | null;
          emails?: Json | null;
          endereco?: Json | null;
          engagement_score?: number | null;
          enriched_at?: string | null;
          enrichment_status?: Database['public']['Enums']['enrichment_status'] | null;
          faturamento_estimado?: number | null;
          first_name?: string | null;
          fit_score?: number | null;
          id?: string | null;
          import_id?: string | null;
          instagram?: string | null;
          is_inbound?: boolean | null;
          job_title?: string | null;
          last_name?: string | null;
          lead_source?: string | null;
          linkedin?: string | null;
          lost_at?: string | null;
          meeting_scheduled_at?: string | null;
          nome_fantasia?: string | null;
          notes?: string | null;
          org_id?: string | null;
          phones?: Json | null;
          porte?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          segmento?: string | null;
          situacao_cadastral?: string | null;
          socios?: Json | null;
          source_id?: string | null;
          status?: Database['public']['Enums']['lead_status'] | null;
          telefone?: string | null;
          updated_at?: string | null;
          website?: string | null;
          won_at?: string | null;
          won_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          assigned_to?: string | null;
          canal?: string | null;
          closer_id?: string | null;
          cnae?: string | null;
          cnpj?: string | null;
          contacted_at?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          custom_field_values?: Json | null;
          deleted_at?: string | null;
          email?: string | null;
          email_bounced_at?: string | null;
          emails?: Json | null;
          endereco?: Json | null;
          engagement_score?: number | null;
          enriched_at?: string | null;
          enrichment_status?: Database['public']['Enums']['enrichment_status'] | null;
          faturamento_estimado?: number | null;
          first_name?: string | null;
          fit_score?: number | null;
          id?: string | null;
          import_id?: string | null;
          instagram?: string | null;
          is_inbound?: boolean | null;
          job_title?: string | null;
          last_name?: string | null;
          lead_source?: string | null;
          linkedin?: string | null;
          lost_at?: string | null;
          meeting_scheduled_at?: string | null;
          nome_fantasia?: string | null;
          notes?: string | null;
          org_id?: string | null;
          phones?: Json | null;
          porte?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          segmento?: string | null;
          situacao_cadastral?: string | null;
          socios?: Json | null;
          source_id?: string | null;
          status?: Database['public']['Enums']['lead_status'] | null;
          telefone?: string | null;
          updated_at?: string | null;
          website?: string | null;
          won_at?: string | null;
          won_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'leads_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_import_id_fkey';
            columns: ['import_id'];
            isOneToOne: false;
            referencedRelation: 'lead_imports';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      org_members: {
        Row: {
          accepted_at: string | null;
          created_at: string | null;
          id: string | null;
          invited_at: string | null;
          org_id: string | null;
          role: Database['public']['Enums']['member_role'] | null;
          status: Database['public']['Enums']['member_status'] | null;
          updated_at: string | null;
          user_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          accepted_at?: string | null;
          created_at?: string | null;
          id?: string | null;
          invited_at?: string | null;
          org_id?: string | null;
          role?: Database['public']['Enums']['member_role'] | null;
          status?: Database['public']['Enums']['member_status'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Update: {
          accepted_at?: string | null;
          created_at?: string | null;
          id?: string | null;
          invited_at?: string | null;
          org_id?: string | null;
          role?: Database['public']['Enums']['member_role'] | null;
          status?: Database['public']['Enums']['member_status'] | null;
          updated_at?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'organization_members_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      v_leads_cadence_limbo: {
        Row: {
          archived_at: string | null;
          assigned_to: string | null;
          callface_enviado_at: string | null;
          canal: string | null;
          closer_id: string | null;
          cnae: string | null;
          cnpj: string | null;
          contacted_at: string | null;
          created_at: string | null;
          created_by: string | null;
          custom_field_values: Json | null;
          deleted_at: string | null;
          email: string | null;
          email_bounced_at: string | null;
          emails: Json | null;
          endereco: Json | null;
          engagement_score: number | null;
          enriched_at: string | null;
          enrichment_status: Database['public']['Enums']['enrichment_status'] | null;
          faturamento_estimado: number | null;
          first_name: string | null;
          fit_score: number | null;
          id: string | null;
          import_id: string | null;
          instagram: string | null;
          is_inbound: boolean | null;
          job_title: string | null;
          last_name: string | null;
          lead_source: string | null;
          linkedin: string | null;
          loss_notes: string | null;
          loss_reason_id: string | null;
          lost_at: string | null;
          meeting_held_at: string | null;
          meeting_scheduled_at: string | null;
          meeting_starts_at: string | null;
          nome_fantasia: string | null;
          notes: string | null;
          org_id: string | null;
          phones: Json | null;
          porte: string | null;
          qualified_at: string | null;
          razao_social: string | null;
          segmento: string | null;
          situacao_cadastral: string | null;
          socios: Json | null;
          source_id: string | null;
          status: Database['public']['Enums']['lead_status'] | null;
          telefone: string | null;
          updated_at: string | null;
          website: string | null;
          whatsapp_abordado_at: string | null;
          whatsapp_invalid_at: string | null;
          won_at: string | null;
          won_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          archived_at?: string | null;
          assigned_to?: string | null;
          callface_enviado_at?: string | null;
          canal?: string | null;
          closer_id?: string | null;
          cnae?: string | null;
          cnpj?: string | null;
          contacted_at?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          custom_field_values?: Json | null;
          deleted_at?: string | null;
          email?: string | null;
          email_bounced_at?: string | null;
          emails?: Json | null;
          endereco?: Json | null;
          engagement_score?: number | null;
          enriched_at?: string | null;
          enrichment_status?: Database['public']['Enums']['enrichment_status'] | null;
          faturamento_estimado?: number | null;
          first_name?: string | null;
          fit_score?: number | null;
          id?: string | null;
          import_id?: string | null;
          instagram?: string | null;
          is_inbound?: boolean | null;
          job_title?: string | null;
          last_name?: string | null;
          lead_source?: string | null;
          linkedin?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          meeting_held_at?: string | null;
          meeting_scheduled_at?: string | null;
          meeting_starts_at?: string | null;
          nome_fantasia?: string | null;
          notes?: string | null;
          org_id?: string | null;
          phones?: Json | null;
          porte?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          segmento?: string | null;
          situacao_cadastral?: string | null;
          socios?: Json | null;
          source_id?: string | null;
          status?: Database['public']['Enums']['lead_status'] | null;
          telefone?: string | null;
          updated_at?: string | null;
          website?: string | null;
          whatsapp_abordado_at?: string | null;
          whatsapp_invalid_at?: string | null;
          won_at?: string | null;
          won_by?: string | null;
        };
        Update: {
          archived_at?: string | null;
          assigned_to?: string | null;
          callface_enviado_at?: string | null;
          canal?: string | null;
          closer_id?: string | null;
          cnae?: string | null;
          cnpj?: string | null;
          contacted_at?: string | null;
          created_at?: string | null;
          created_by?: string | null;
          custom_field_values?: Json | null;
          deleted_at?: string | null;
          email?: string | null;
          email_bounced_at?: string | null;
          emails?: Json | null;
          endereco?: Json | null;
          engagement_score?: number | null;
          enriched_at?: string | null;
          enrichment_status?: Database['public']['Enums']['enrichment_status'] | null;
          faturamento_estimado?: number | null;
          first_name?: string | null;
          fit_score?: number | null;
          id?: string | null;
          import_id?: string | null;
          instagram?: string | null;
          is_inbound?: boolean | null;
          job_title?: string | null;
          last_name?: string | null;
          lead_source?: string | null;
          linkedin?: string | null;
          loss_notes?: string | null;
          loss_reason_id?: string | null;
          lost_at?: string | null;
          meeting_held_at?: string | null;
          meeting_scheduled_at?: string | null;
          meeting_starts_at?: string | null;
          nome_fantasia?: string | null;
          notes?: string | null;
          org_id?: string | null;
          phones?: Json | null;
          porte?: string | null;
          qualified_at?: string | null;
          razao_social?: string | null;
          segmento?: string | null;
          situacao_cadastral?: string | null;
          socios?: Json | null;
          source_id?: string | null;
          status?: Database['public']['Enums']['lead_status'] | null;
          telefone?: string | null;
          updated_at?: string | null;
          website?: string | null;
          whatsapp_abordado_at?: string | null;
          whatsapp_invalid_at?: string | null;
          won_at?: string | null;
          won_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'leads_closer_id_fkey';
            columns: ['closer_id'];
            isOneToOne: false;
            referencedRelation: 'closers';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_import_id_fkey';
            columns: ['import_id'];
            isOneToOne: false;
            referencedRelation: 'lead_imports';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_loss_reason_id_fkey';
            columns: ['loss_reason_id'];
            isOneToOne: false;
            referencedRelation: 'loss_reasons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'leads_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      v_meeting_webhook_candidates: {
        Row: {
          calendar_event_id: string | null;
          first_name: string | null;
          last_name: string | null;
          lead_id: string | null;
          meet_link: string | null;
          meeting_scheduled_at: string | null;
          meeting_starts_at: string | null;
          nome_fantasia: string | null;
          org_id: string | null;
          razao_social: string | null;
          responsavel: string | null;
          responsavel_email: string | null;
          sdr_user_id: string | null;
          whatsapp_phone: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'leads_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      v_reminders_due: {
        Row: {
          calendar_event_id: string | null;
          channel: string | null;
          context: string | null;
          email: string | null;
          fire_at: string | null;
          first_name: string | null;
          last_name: string | null;
          lead_id: string | null;
          meet_link: string | null;
          meeting_scheduled_at: string | null;
          meeting_starts_at: string | null;
          message_template_id: string | null;
          nome_fantasia: string | null;
          org_id: string | null;
          razao_social: string | null;
          reminder_step_id: string | null;
          sdr_user_id: string | null;
          step_order: number | null;
          whatsapp_phone: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'leads_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reminder_steps_message_template_id_fkey';
            columns: ['message_template_id'];
            isOneToOne: false;
            referencedRelation: 'message_templates';
            referencedColumns: ['id'];
          },
        ];
      };
      vw_callface_reciclagem: {
        Row: {
          lead_id: string | null;
          lost_at: string | null;
          motivo: string | null;
          nome: string | null;
          org_id: string | null;
          telefone: string | null;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: 'leads_org_id_fkey';
            columns: ['org_id'];
            isOneToOne: false;
            referencedRelation: 'organizations';
            referencedColumns: ['id'];
          },
        ];
      };
      vw_confirmacao_ligacao_hoje: {
        Row: {
          calendar_id: string | null;
          event_id: string | null;
          id: number | null;
          lead_id: string | null;
          ligacao_tentativas: number | null;
          link_reuniao: string | null;
          nome: string | null;
          responsavel: string | null;
          reuniao_em: string | null;
          sdr: string | null;
          status_d1: string | null;
          telefone: string | null;
          telefone_sem_ddi: string | null;
        };
        ComputedFields: never;
        Insert: {
          calendar_id?: string | null;
          event_id?: string | null;
          id?: number | null;
          lead_id?: string | null;
          ligacao_tentativas?: number | null;
          link_reuniao?: string | null;
          nome?: string | null;
          responsavel?: string | null;
          reuniao_em?: string | null;
          sdr?: string | null;
          status_d1?: string | null;
          telefone?: string | null;
          telefone_sem_ddi?: never;
        };
        Update: {
          calendar_id?: string | null;
          event_id?: string | null;
          id?: number | null;
          lead_id?: string | null;
          ligacao_tentativas?: number | null;
          link_reuniao?: string | null;
          nome?: string | null;
          responsavel?: string | null;
          reuniao_em?: string | null;
          sdr?: string | null;
          status_d1?: string | null;
          telefone?: string | null;
          telefone_sem_ddi?: never;
        };
        Relationships: [];
      };
      vw_consentimento_liberados: {
        Row: {
          empresa: string | null;
          intencao: string | null;
          lead_id: string | null;
          primeiro_nome: string | null;
          respondido_at: string | null;
          resposta_texto: string | null;
          telefone_e164: string | null;
        };
        ComputedFields: never;
        Insert: {
          empresa?: string | null;
          intencao?: string | null;
          lead_id?: string | null;
          primeiro_nome?: string | null;
          respondido_at?: string | null;
          resposta_texto?: string | null;
          telefone_e164?: string | null;
        };
        Update: {
          empresa?: string | null;
          intencao?: string | null;
          lead_id?: string | null;
          primeiro_nome?: string | null;
          respondido_at?: string | null;
          resposta_texto?: string | null;
          telefone_e164?: string | null;
        };
        Relationships: [];
      };
      vw_consentimento_resumo: {
        Row: {
          aceitaram: number | null;
          aptos: number | null;
          com_interesse: number | null;
          enviados: number | null;
          falhas: number | null;
          onda: number | null;
          pct_aceite: number | null;
          recusaram: number | null;
          responderam: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_entrega_por_numero: {
        Row: {
          dia: string | null;
          entregues: number | null;
          enviadas: number | null;
          falhas: number | null;
          lidas: number | null;
          numero: string | null;
          optout_131050: number | null;
          suprimidas_131049: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_mb_indicacoes: {
        Row: {
          ano: number | null;
          indicacoes: number | null;
          investidor: string | null;
          mes: number | null;
          mes_ref: string | null;
          reunioes_marcadas: number | null;
          reunioes_realizadas: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_no_show_fora_do_retrovisor: {
        Row: {
          first_name: string | null;
          horas_desde: number | null;
          lead_id: string | null;
          meeting_starts_at: string | null;
          nome_fantasia: string | null;
          quando: string | null;
          situacao: string | null;
          status: string | null;
          telefone: string | null;
          teve_toque_1: boolean | null;
          teve_toque_2: boolean | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_no_show_para_ligar: {
        Row: {
          calendar_id: string | null;
          horas_desde: number | null;
          lead_id: string | null;
          ligacao_tentativas: number | null;
          linha_id: number | null;
          link_reuniao: string | null;
          meeting_starts_at: string | null;
          nome: string | null;
          nome_fantasia: string | null;
          quando: string | null;
          responsavel: string | null;
          telefone_digitos: string | null;
          whatsapp_enviado_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_no_show_para_remarcar: {
        Row: {
          first_name: string | null;
          horas_desde: number | null;
          lead_id: string | null;
          meeting_starts_at: string | null;
          nome_fantasia: string | null;
          quando: string | null;
          telefone_e164: string | null;
          toque: number | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
      vw_sla_qualificacao_sdr: {
        Row: {
          bateu: number | null;
          div_cadastro: number | null;
          div_decisor: number | null;
          div_dor: number | null;
          div_timing: number | null;
          div_verba: number | null;
          divergiu: number | null;
          mes: string | null;
          nao_validado: number | null;
          pct_aderencia: number | null;
          reunioes_realizadas: number | null;
          sdr_id: string | null;
          sdr_nome: string | null;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      advance_enrollment_after_step: {
        Args: {
          p_enrollment_id: string;
          p_executed_step_id: string;
          p_performed_by: string;
        };
        Returns: {
          advanced: boolean;
          completed: boolean;
          new_step: number;
        }[];
      };
      aplicar_reagendamento: {
        Args: { p_event_id: string; p_novo_inicio: string };
        Returns: Json;
      };
      assign_lead_by_policy: {
        Args: {
          p_expected_cursor_version: number;
          p_lead_id: string;
          p_org_id: string;
          p_user_id: string;
        };
        Returns: {
          assigned_to: string;
          cursor_version: number;
          outcome: string;
        }[];
      };
      atualizar_convite_reuniao: {
        Args: {
          p_calendar_id?: string;
          p_duracao?: string;
          p_event_id_antigo: string;
          p_event_id_novo: string;
          p_inicio: string;
          p_lead_id: string;
        };
        Returns: string;
      };
      authorize_number_recovery_with_audit: {
        Args: {
          p_actor_user_id: string;
          p_expected_blocked_at: string;
          p_idempotency_token: string;
          p_instance_id: string;
          p_note: string;
          p_org_id: string;
          p_recovered_at: string;
        };
        Returns: Json;
      };
      bdr_step_execution_id: {
        Args: { p_attempt: number; p_enrollment_id: string; p_step_id: string };
        Returns: string;
      };
      bdr_ultimo_engajamento_email: {
        Args: { p_lead_id: string };
        Returns: string;
      };
      begin_email_step: {
        Args: {
          p_execution_id: string;
          p_org_id: string;
          p_rfc_message_id: string;
        };
        Returns: {
          enrollment_id: string;
          estado: string;
          lead_id: string;
          rfc_message_id: string;
        }[];
      };
      calculate_engagement_score: {
        Args: { p_lead_id: string };
        Returns: number;
      };
      calculate_tier_from_faixa: {
        Args: { faixa_input: string };
        Returns: string;
      };
      calculate_tier_from_faturamento: {
        Args: { faturamento_reais: number };
        Returns: string;
      };
      claim_conversation_ownership: {
        Args: {
          p_actor_source?: string;
          p_actor_user_id?: string;
          p_automation_mode?: string;
          p_channel: string;
          p_contact_id?: string;
          p_contact_identity: string;
          p_lead_id: string;
          p_org_id: string;
          p_provider?: string;
          p_reason?: string;
          p_user_id: string;
        };
        Returns: {
          outcome: string;
          owner_user_id: string;
          ownership_id: string;
          version: number;
        }[];
      };
      claim_due_steps: {
        Args: {
          p_cadence_ids: string[];
          p_channel?: string;
          p_exige_abertura_email?: boolean;
          p_lease_minutes?: number;
          p_limit?: number;
          p_org_id: string;
          p_owner?: string;
        };
        Returns: {
          activity_name: string;
          attempt: number;
          cadence_id: string;
          cadence_name: string;
          call_provider: string;
          channel: string;
          dono: string;
          enrollment_id: string;
          execution_id: string;
          instructions: string;
          lead_abriu_email_em: string;
          lead_cargo: string;
          lead_custom: Json;
          lead_email: string;
          lead_empresa: string;
          lead_id: string;
          lead_nome: string;
          lead_segmento: string;
          lead_telefone: string;
          lead_telefone_fixo: string;
          lease_until: string;
          next_step_due: string;
          org_id: string;
          recuperada: boolean;
          step_id: string;
          step_order: number;
        }[];
      };
      claim_email_conversation: {
        Args: { p_id: string; p_lease_seconds?: number; p_owner: string };
        Returns: boolean;
      };
      claim_send: {
        Args: {
          p_lease_owner: string;
          p_lease_seconds?: number;
          p_org_id: string;
        };
        Returns: {
          attempts: number;
          channel: string;
          command: Json;
          lead_id: string;
          lease_expires_at: string;
          outbox_id: string;
          outcome: string;
          provider: string;
          suppressed_count: number;
          uncertain_count: number;
          version: number;
        }[];
      };
      cleanup_provider_events: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      confirm_email_step: {
        Args: {
          p_conteudo?: string;
          p_evento: string;
          p_execution_id: string;
          p_gmail_message_id?: string;
          p_interaction_id?: string;
          p_metadata?: Json;
          p_org_id: string;
          p_performed_by: string;
        };
        Returns: {
          advanced: boolean;
          aplicado: boolean;
          completed: boolean;
          duplicado: boolean;
          enrollment_id: string;
          interaction_id: string;
          lead_id: string;
          motivo: string;
          new_step: number;
        }[];
      };
      confirm_external_step: {
        Args: {
          p_call_sid?: string;
          p_event_id: string;
          p_evento: string;
          p_execution_id: string;
          p_org_id: string;
          p_payload?: Json;
          p_performed_by?: string;
          p_resultado?: Json;
        };
        Returns: {
          advanced: boolean;
          aplicado: boolean;
          cadence_id: string;
          completed: boolean;
          duplicado: boolean;
          enrollment_id: string;
          interaction_id: string;
          lead_id: string;
          motivo: string;
          new_step: number;
          step_id: string;
        }[];
      };
      confirm_send: {
        Args: {
          p_error?: string;
          p_expected_version: number;
          p_external_id?: string;
          p_lease_owner: string;
          p_org_id: string;
          p_outbox_id: string;
          p_target: string;
        };
        Returns: {
          outbox_id: string;
          outcome: string;
          status: string;
          version: number;
        }[];
      };
      consentimento_alimentar_inbound: {
        Args: { p_onda?: number };
        Returns: number;
      };
      consentimento_proximos: {
        Args: { p_lote: number; p_onda: number; p_teto_dia: number };
        Returns: {
          lead_id: string;
          primeiro_nome: string;
          telefone_e164: string;
        }[];
      };
      copiloto_leads_qualificacao: {
        Args: { p_lead_ids: string[] };
        Returns: {
          fit_score: number;
          lead_id: string;
          porte: string;
          qualificacao: Json;
          segmento: string;
        }[];
      };
      copiloto_match_lead: {
        Args: { p_emails: string[] };
        Returns: {
          canal: string;
          cnpj: string;
          email: string;
          empresa: string;
          faturamento_estimado: number;
          first_name: string;
          fit_score: number;
          is_inbound: boolean;
          job_title: string;
          last_name: string;
          lead_id: string;
          lead_source: string;
          notes: string;
          porte: string;
          qualificacao: Json;
          segmento: string;
          telefone: string;
        }[];
      };
      count_activities_by_performer: {
        Args: {
          p_cadence_ids?: string[];
          p_end: string;
          p_org_id: string;
          p_start: string;
        };
        Returns: {
          cnt: number;
          performer_id: string;
        }[];
      };
      count_leads_by_loss_reason: {
        Args: { p_org_id: string };
        Returns: {
          cnt: number;
          loss_reason_id: string;
        }[];
      };
      count_leads_by_status: {
        Args: { p_org_id: string };
        Returns: {
          cnt: number;
          status: string;
        }[];
      };
      count_leads_opened_by_sdr: {
        Args: {
          p_cadence_ids?: string[];
          p_end: string;
          p_org_id: string;
          p_start: string;
        };
        Returns: {
          cnt: number;
          performer_id: string;
        }[];
      };
      count_leads_opened_by_sdr_daily: {
        Args: {
          p_cadence_ids?: string[];
          p_end: string;
          p_org_id: string;
          p_start: string;
        };
        Returns: {
          opened_at: string;
          performer_id: string;
        }[];
      };
      dados_para_novo_evento: { Args: { p_lead_id: string }; Returns: Json };
      derive_segmento: {
        Args: { cnae: string; fantasia: string; razao: string };
        Returns: string;
      };
      derive_segmento_from_cnae: {
        Args: { cnae_input: string };
        Returns: string;
      };
      derive_segmento_from_nome: {
        Args: { fantasia: string; razao: string };
        Returns: string;
      };
      effective_due_brt: { Args: { ts: string }; Returns: string };
      enqueue_send: {
        Args: {
          p_channel: string;
          p_command: Json;
          p_contact_identity: string;
          p_idempotency_key: string;
          p_lead_id: string;
          p_org_id: string;
          p_provider: string;
        };
        Returns: {
          outbox_id: string;
          outcome: string;
          status: string;
          version: number;
        }[];
      };
      enriquecer_lead: {
        Args: { p_data: Json; p_lead_id: string };
        Returns: undefined;
      };
      extract_website_from_email: {
        Args: { email_input: string };
        Returns: string;
      };
      faxina_leads_sem_site: { Args: { p_limite?: number }; Returns: number };
      fetch_conversion_ranking_data: {
        Args: { p_end: string; p_org_id: string; p_start: string };
        Returns: {
          assigned_to: string;
          lead_id: string;
          status: string;
          won_by: string;
          won_in_period: boolean;
        }[];
      };
      fetch_inactive_enrollment_candidates: {
        Args: { p_include_completed?: boolean };
        Returns: {
          auto_loss_after_days: number;
          auto_loss_reason_id: string;
          cadence_id: string;
          enrollment_id: string;
          enrollment_status: string;
          inactive_days: number;
          lead_id: string;
          org_id: string;
        }[];
      };
      fetch_overdue_manual_activities: {
        Args: Record<PropertyKey, never>;
        Returns: {
          assigned_to: string;
          channel: string;
          lead_id: string;
          org_id: string;
        }[];
      };
      find_lead_id_by_phone: {
        Args: {
          p_org_id: string;
          p_phone_digits: string;
          p_sdr_user_id?: string;
        };
        Returns: string;
      };
      find_lead_ids_by_phone: {
        Args: { p_org_id: string; p_phone_digits: string };
        Returns: string[];
      };
      find_meetings_pending_outcome: {
        Args: Record<PropertyKey, never>;
        Returns: {
          assigned_to: string;
          checkpoint_at: string;
          closer_id: string;
          escalated: boolean;
          has_open_feedback: boolean;
          has_pending_activity: boolean;
          lead_id: string;
          meeting_end: string;
          org_id: string;
          won_by: string;
        }[];
      };
      find_pending_invite_by_email: {
        Args: { p_email: string };
        Returns: {
          member_id: string;
          user_id: string;
        }[];
      };
      find_user_id_by_email: { Args: { p_email: string }; Returns: string };
      gerar_nome_curto: {
        Args: { p_nome_fantasia: string; p_razao_social: string };
        Returns: string;
      };
      gerar_nome_curto_socio: {
        Args: { p_nome_completo: string };
        Returns: string;
      };
      get_calls_for_v4sales:
        | { Args: { p_from_date?: string; p_limit?: number }; Returns: Json }
        | { Args: { p_month?: number; p_year?: number }; Returns: Json };
      get_calls_for_v4sales_by_ids: { Args: { p_ids: string[] }; Returns: Json };
      get_conversion_universe: {
        Args: {
          p_cadence_id?: string;
          p_end: string;
          p_start: string;
          p_user_ids?: string[];
        };
        Returns: {
          created_by: string;
          enrollments: Json;
          has_meeting_scheduled: boolean;
          has_replied: boolean;
          has_sent: boolean;
          lead_id: string;
          status: Database['public']['Enums']['lead_status'];
          won_at: string;
        }[];
      };
      get_distinct_lead_canais: {
        Args: Record<PropertyKey, never>;
        Returns: {
          canal: string;
        }[];
      };
      get_distinct_lead_cnaes: {
        Args: Record<PropertyKey, never>;
        Returns: {
          cnae: string;
        }[];
      };
      get_executed_steps: {
        Args: {
          p_cadence_ids: string[];
          p_lead_ids: string[];
          p_step_ids: string[];
        };
        Returns: {
          cadence_id: string;
          lead_id: string;
          step_id: string;
        }[];
      };
      get_indicacoes_leads_lookup: {
        Args: { p_api_token?: string };
        Returns: Json;
      };
      get_indicacoes_ranking: {
        Args: { p_api_token?: string; p_month: number; p_year: number };
        Returns: Json;
      };
      get_indicacoes_reunioes_realizadas: {
        Args: { p_api_token?: string; p_month: number; p_year: number };
        Returns: Json;
      };
      get_interaction_counts: {
        Args: {
          p_cadence_id?: string;
          p_end: string;
          p_exclude_channels: Database['public']['Enums']['channel_type'][];
          p_start: string;
          p_user_ids?: string[];
        };
        Returns: {
          channel: Database['public']['Enums']['channel_type'];
          day_brt: string;
          distinct_leads: number;
          first_at: string;
          last_at: string;
          n: number;
          performed_by: string;
          row_kind: string;
          type: Database['public']['Enums']['interaction_type'];
        }[];
      };
      get_leads_for_v4sales: {
        Args: { p_api_token: string; p_from_date?: string };
        Returns: Json[];
      };
      get_sdr_atividades_atrasadas_v4: {
        Args: { p_api_token?: string; p_org_id: string };
        Returns: {
          atrasadas: number;
          email: string;
        }[];
      };
      get_sdr_leads_abertos: {
        Args: { p_month: number; p_year: number };
        Returns: Json;
      };
      get_sdr_leads_abertos_v2: {
        Args: { p_api_token: string; p_month: number; p_year: number };
        Returns: Json;
      };
      get_sdr_leads_para_abrir: {
        Args: Record<PropertyKey, never>;
        Returns: {
          email: string;
          na_fila: number;
        }[];
      };
      get_sdr_leads_para_abrir_v2: {
        Args: { p_api_token?: string; p_org_id: string };
        Returns: {
          email: string;
          na_fila: number;
        }[];
      };
      get_user_profiles: {
        Args: { p_user_ids: string[] };
        Returns: {
          avatar_url: string;
          email: string;
          full_name: string;
          id: string;
        }[];
      };
      hard_delete_lead: { Args: { p_lead: string }; Returns: string };
      increment_ai_usage: {
        Args: {
          p_default_limit: number;
          p_org_id: string;
          p_tokens: number;
          p_usage_date: string;
        };
        Returns: {
          out_count: number;
          out_limit: number;
        }[];
      };
      ingest_callface_call: { Args: { p_payload: Json }; Returns: Json };
      is_business_day_brt: { Args: { d: string }; Returns: boolean };
      is_manager: { Args: Record<PropertyKey, never>; Returns: boolean };
      lead_belongs_to_user_org: {
        Args: { p_lead_id: string };
        Returns: boolean;
      };
      lead_visibility_mode: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      leads_opened_events: {
        Args: { p_cadence_ids?: string[]; p_org_id: string };
        Returns: {
          assigned_to: string;
          cadence_id: string;
          lead_id: string;
          opened_at: string;
        }[];
      };
      leads_without_active_enrollment: {
        Args: { p_org_id: string };
        Returns: string[];
      };
      list_overdue_activities_brt: {
        Args: { p_cutoff: string; p_org_id: string };
        Returns: {
          assigned_to: string;
          enrollment_id: string;
          lead_id: string;
          step_id: string;
        }[];
      };
      list_overdue_enrollments_brt: {
        Args: { p_cutoff: string; p_org_id: string };
        Returns: {
          id: string;
        }[];
      };
      marcar_interacao_confirmacao: {
        Args: { p_telefone?: string; p_tipo: string; p_wamid: string };
        Returns: Json;
      };
      marcar_resposta_no_show: {
        Args: { p_resposta: string; p_telefone?: string; p_wamid: string };
        Returns: Json;
      };
      match_lead_contacts_by_phone: {
        Args: { p_org_id: string; p_variants: string[] };
        Returns: {
          lead_contact_id: string;
          lead_id: string;
        }[];
      };
      merge_calls_metadata: {
        Args: {
          p_id: string;
          p_only_if_ai_outcome_status?: string;
          p_only_if_disposition_null?: boolean;
          p_org_id?: string;
          p_patch: Json;
          p_sdr_disposition?: Database['public']['Enums']['call_disposition'];
        };
        Returns: boolean;
      };
      merge_interactions_metadata: { Args: { p_items: Json }; Returns: number };
      normalizar_celular_br: { Args: { p_tel: string }; Returns: string };
      normalize_br_phone: { Args: { raw: string }; Returns: string };
      normalize_segmento: {
        Args: { p_org: string; p_val: string };
        Returns: Record<string, unknown>;
      };
      overdue_cutoff_brt: { Args: { p_now?: string }; Returns: string };
      phone_digits: {
        Args: { '': Database['public']['Tables']['leads']['Row'] };
        Returns: {
          error: true;
        } & 'the function public.phone_digits with parameter or with a single unnamed json/jsonb parameter, but no matches were found in the schema cache';
      };
      pode_enviar_confirmacao: {
        Args: {
          p_event_id: string;
          p_momento: string;
          p_pular_se_confirmado?: boolean;
        };
        Returns: Json;
      };
      push_calls_to_v4sales: {
        Args: { p_month?: number; p_year?: number };
        Returns: Json;
      };
      push_first_touch_to_v4sales: {
        Args: { p_apikey: string; p_batch?: number; p_from?: string };
        Returns: Json;
      };
      recalc_engagement_score: {
        Args: { p_lead_id: string };
        Returns: undefined;
      };
      reconcile_send: {
        Args: {
          p_command_patch?: Json;
          p_error?: string;
          p_expected_version: number;
          p_external_id?: string;
          p_org_id: string;
          p_outbox_id: string;
          p_source: string;
          p_target: string;
        };
        Returns: {
          outbox_id: string;
          outcome: string;
          status: string;
          version: number;
        }[];
      };
      record_number_health_window: {
        Args: {
          p_failures?: number;
          p_instance_id: string;
          p_org_id: string;
          p_replies?: number;
          p_restriction_events?: number;
          p_sent_new_contacts?: number;
          p_sent_to_respondents?: number;
          p_trusted_reports?: number;
          p_window_date: string;
        };
        Returns: undefined;
      };
      registrar_disparo_no_show: {
        Args: {
          p_erro?: string;
          p_lead_id: string;
          p_meeting_starts_at: string;
          p_nome: string;
          p_telefone: string;
          p_toque?: number;
          p_wamid?: string;
        };
        Returns: number;
      };
      registrar_envio_confirmacao: {
        Args: {
          p_calendar_id: string;
          p_event_id: string;
          p_lead_id: string;
          p_link: string;
          p_momento: string;
          p_nome: string;
          p_responsavel: string;
          p_reuniao_em: string;
          p_sdr?: string;
          p_telefone: string;
          p_wamid?: string;
        };
        Returns: number;
      };
      registrar_envio_consentimento: {
        Args: { p_erro?: string; p_lead_id: string; p_wamid: string };
        Returns: undefined;
      };
      registrar_novo_evento_no_show: {
        Args: { p_event_id: string; p_inicio: string; p_lead_id: string };
        Returns: Json;
      };
      registrar_qualidade_numero: {
        Args: {
          p_de: string;
          p_detalhe?: Json;
          p_evento: string;
          p_para: string;
          p_phone_number: string;
        };
        Returns: number;
      };
      registrar_resposta_consentimento: {
        Args: {
          p_contexto_wamid: string;
          p_intencao: string;
          p_origem: string;
          p_telefone: string;
          p_texto: string;
        };
        Returns: {
          consentimento: string;
          empresa: string;
          encontrado: boolean;
          intencao: string;
          lead_id: string;
          primeira_resposta: boolean;
          primeiro_nome: string;
          telefone_e164: string;
        }[];
      };
      registrar_status_mensagem:
        | { Args: { p_eventos: Json }; Returns: Json }
        | {
            Args: {
              p_display_phone_number?: string;
              p_eventos: Json;
              p_phone_number_id?: string;
            };
            Returns: Json;
          };
      release_email_conversation_lock: {
        Args: { p_id: string; p_owner: string };
        Returns: boolean;
      };
      release_step_claim: {
        Args: {
          p_execution_id: string;
          p_motivo?: string;
          p_nova_tentativa?: boolean;
          p_org_id: string;
          p_owner?: string;
        };
        Returns: {
          liberada: boolean;
          motivo: string;
        }[];
      };
      renew_email_conversation_lock: {
        Args: { p_id: string; p_lease_seconds?: number; p_owner: string };
        Returns: boolean;
      };
      renew_step_lease: {
        Args: {
          p_execution_id: string;
          p_lease_minutes?: number;
          p_org_id: string;
          p_owner?: string;
        };
        Returns: boolean;
      };
      seed_anti_no_show_steps: { Args: { p_org: string }; Returns: undefined };
      send_outbox_suppression_reason: {
        Args: {
          p_channel: string;
          p_contact_identity: string;
          p_lead_id: string;
          p_org_id: string;
        };
        Returns: string;
      };
      set_primary_lead_contact: {
        Args: { p_contact_id: string };
        Returns: undefined;
      };
      show_limit: { Args: Record<PropertyKey, never>; Returns: number };
      show_trgm: { Args: { '': string }; Returns: string[] };
      skip_weekend_brt: { Args: { ts: string }; Returns: string };
      sync_lead_meeting_starts_at: {
        Args: { p_lead_id: string };
        Returns: undefined;
      };
      tallis_checar_saude: { Args: { p_limite?: number }; Returns: Json };
      tallis_empresa_msg: { Args: { p: string }; Returns: string };
      tallis_proximos: {
        Args: { p_qtd?: number };
        Returns: {
          e164: string;
          empresa: string;
          empresa_msg: string;
          id: string;
          nome: string;
          ordem: number;
        }[];
      };
      tallis_registrar_envio: {
        Args: {
          p_erro?: string;
          p_id: string;
          p_variante?: string;
          p_wamid: string;
        };
        Returns: boolean;
      };
      tallis_resposta: {
        Args: { p_telefone: string; p_texto: string };
        Returns: Json;
      };
      transfer_conversation_ownership: {
        Args: {
          p_actor_source?: string;
          p_actor_user_id?: string;
          p_channel: string;
          p_contact_identity: string;
          p_expected_version: number;
          p_org_id: string;
          p_reason: string;
          p_to_user_id: string;
        };
        Returns: {
          outcome: string;
          owner_user_id: string;
          ownership_id: string;
          version: number;
        }[];
      };
      update_call_from_webhook: {
        Args: {
          p_api4com_call_id: string;
          p_duration?: number;
          p_record_url?: string;
          p_started_at?: string;
        };
        Returns: {
          duration_seconds: number;
          id: string;
          lead_id: string;
          recording_url: string;
        }[];
      };
      uptime_monitor_tick: { Args: Record<PropertyKey, never>; Returns: Json };
      uptime_probe: {
        Args: { p_expect_body_like?: string; p_url: string };
        Returns: {
          error: string;
          latency_ms: number;
          ok: boolean;
          status_code: number;
        }[];
      };
      uptime_send_alert: {
        Args: {
          p_error?: string;
          p_kind: string;
          p_monitor: Omit<
            Database['public']['Tables']['uptime_monitors']['Row'],
            Database['public']['Tables']['uptime_monitors']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      user_org_id: { Args: Record<PropertyKey, never>; Returns: string };
      v4os_escopo: {
        Args: { p_org: string; p_user: string };
        Returns: {
          modo: string;
          usuario: string;
        }[];
      };
      verify_api_secret: {
        Args: { p_name: string; p_token: string };
        Returns: boolean;
      };
    };
    Enums: {
      cadence_status: 'draft' | 'active' | 'paused' | 'archived';
      call_disposition:
        | 'relevant_conversation'
        | 'answered_no_progress'
        | 'callback_requested'
        | 'no_answer'
        | 'technical_failure'
        | 'voicemail'
        | 'referred_contact';
      call_status: 'significant' | 'not_significant' | 'no_contact' | 'busy' | 'not_connected';
      call_type: 'inbound' | 'outbound' | 'manual';
      channel_type:
        | 'email'
        | 'whatsapp'
        | 'phone'
        | 'linkedin'
        | 'research'
        | 'calendar'
        | 'system'
        | 'crm';
      closer_feedback_result: 'meeting_done' | 'no_show' | 'rescheduled' | 'disqualified';
      closer_qualificacao_aderencia: 'bateu' | 'divergiu' | 'nao_validado';
      connection_status: 'connected' | 'disconnected' | 'error' | 'syncing';
      crm_type: 'hubspot' | 'pipedrive' | 'rdstation' | 'kommo';
      enrichment_status: 'pending' | 'enriching' | 'enriched' | 'enrichment_failed' | 'not_found';
      enrollment_status: 'active' | 'paused' | 'completed' | 'replied' | 'bounced' | 'unsubscribed';
      import_status: 'processing' | 'completed' | 'failed';
      interaction_type:
        | 'sent'
        | 'delivered'
        | 'opened'
        | 'clicked'
        | 'replied'
        | 'bounced'
        | 'failed'
        | 'meeting_scheduled'
        | 'crm_synced'
        | 'crm_deal_created';
      lead_status: 'new' | 'contacted' | 'qualified' | 'won' | 'unqualified' | 'archived';
      member_role: 'manager' | 'sdr';
      member_status: 'invited' | 'active' | 'suspended' | 'removed';
      notification_type:
        | 'lead_replied'
        | 'lead_opened'
        | 'lead_clicked'
        | 'lead_bounced'
        | 'sync_completed'
        | 'integration_error'
        | 'member_invited'
        | 'member_joined'
        | 'usage_limit_alert'
        | 'trial_expiring'
        | 'activity_reminder'
        | 'meeting_reminder'
        | 'closer_feedback'
        | 'lead_won'
        | 'lead_lost'
        | 'import_completed'
        | 'goal_reached'
        | 'cadence_completed'
        | 'whatsapp_reply'
        | 'lead_inbound';
      subscription_status: 'active' | 'past_due' | 'canceled' | 'trialing';
      sync_direction: 'push' | 'pull';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema['Tables']
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema['Enums']
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      cadence_status: ['draft', 'active', 'paused', 'archived'],
      call_disposition: [
        'relevant_conversation',
        'answered_no_progress',
        'callback_requested',
        'no_answer',
        'technical_failure',
        'voicemail',
        'referred_contact',
      ],
      call_status: ['significant', 'not_significant', 'no_contact', 'busy', 'not_connected'],
      call_type: ['inbound', 'outbound', 'manual'],
      channel_type: [
        'email',
        'whatsapp',
        'phone',
        'linkedin',
        'research',
        'calendar',
        'system',
        'crm',
      ],
      closer_feedback_result: ['meeting_done', 'no_show', 'rescheduled', 'disqualified'],
      closer_qualificacao_aderencia: ['bateu', 'divergiu', 'nao_validado'],
      connection_status: ['connected', 'disconnected', 'error', 'syncing'],
      crm_type: ['hubspot', 'pipedrive', 'rdstation', 'kommo'],
      enrichment_status: ['pending', 'enriching', 'enriched', 'enrichment_failed', 'not_found'],
      enrollment_status: ['active', 'paused', 'completed', 'replied', 'bounced', 'unsubscribed'],
      import_status: ['processing', 'completed', 'failed'],
      interaction_type: [
        'sent',
        'delivered',
        'opened',
        'clicked',
        'replied',
        'bounced',
        'failed',
        'meeting_scheduled',
        'crm_synced',
        'crm_deal_created',
      ],
      lead_status: ['new', 'contacted', 'qualified', 'won', 'unqualified', 'archived'],
      member_role: ['manager', 'sdr'],
      member_status: ['invited', 'active', 'suspended', 'removed'],
      notification_type: [
        'lead_replied',
        'lead_opened',
        'lead_clicked',
        'lead_bounced',
        'sync_completed',
        'integration_error',
        'member_invited',
        'member_joined',
        'usage_limit_alert',
        'trial_expiring',
        'activity_reminder',
        'meeting_reminder',
        'closer_feedback',
        'lead_won',
        'lead_lost',
        'import_completed',
        'goal_reached',
        'cadence_completed',
        'whatsapp_reply',
        'lead_inbound',
      ],
      subscription_status: ['active', 'past_due', 'canceled', 'trialing'],
      sync_direction: ['push', 'pull'],
    },
  },
} as const;
