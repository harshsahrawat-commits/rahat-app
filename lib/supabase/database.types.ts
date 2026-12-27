// The database's shape for TypeScript: every table and function in `public`.
// Made by `supabase gen types`, with a few entries kept by hand, each explained
// where it stands (chiefly columns that can be empty, which the generator would
// type as never empty). Update it in the same pull request as the migration
// that changes the schema; the steps, and the list of what to keep, are in
// docs/operations.md, "Regenerating the database types".
// Regenerated in full from the local stack on 2026-10-01 for step 5a
// (migration 20261001120000, 40 migrations; 41 with 20261001130000):
// Supabase CLI 2.118 writes the file unformatted, so it was formatted with
// `npx oxfmt` and the trailing semicolons removed, which keeps the layout.
// Checked against a fresh regeneration on 2026-10-03 for the access rule's
// tidy-up (20261003230000, 47 migrations), on 2026-10-04 for retiring the
// hidden split (20261004120000, 48 migrations), and on 2026-10-05 for
// admitting a child (20261005120000, 49), admissions settings
// (20261005140000, 50), the public admission form (20261005160000, 51), its
// documents (20261005180000, 52) and the office's decisions (20261005200000,
// 53): only their changes differ.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: { extensions?: Json; operationName?: string; query?: string; variables?: Json }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      academic_sessions: {
        Row: {
          archived_at: string | null
          created_at: string
          ends_on: string
          id: string
          name: string
          school_id: string
          starts_on: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          ends_on: string
          id?: string
          name: string
          school_id: string
          starts_on: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          ends_on?: string
          id?: string
          name?: string
          school_id?: string
          starts_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "academic_sessions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      admission_age_rules: {
        Row: {
          class_level_id: string
          created_at: string
          id: string
          max_months: number | null
          min_months: number
          reference_date: string
          relaxation_days: number
          school_id: string
          session_id: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          class_level_id: string
          created_at?: string
          id?: string
          max_months?: number | null
          min_months: number
          reference_date: string
          relaxation_days?: number
          school_id: string
          session_id: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          class_level_id?: string
          created_at?: string
          id?: string
          max_months?: number | null
          min_months?: number
          reference_date?: string
          relaxation_days?: number
          school_id?: string
          session_id?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admission_age_rules_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_age_rules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_age_rules_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_age_rules_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      admission_application_claims: {
        Row: {
          application_id: string
          by_rahat: boolean
          created_at: string
          decided_at: string | null
          decided_by: string | null
          details: NonNullable<Json>
          finding: string | null
          found: string | null
          id: string
          kind: string
          locality_id: string | null
          locality_typed: string | null
          note: string | null
          option_id: string | null
          original_seen_at: string | null
          original_seen_by: string | null
          placed_option_id: string | null
          reason: string | null
          scheme_id: string
          school_id: string
          status: string
        }
        Insert: {
          application_id: string
          by_rahat?: boolean
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          details?: NonNullable<Json>
          finding?: string | null
          found?: string | null
          id?: string
          kind: string
          locality_id?: string | null
          locality_typed?: string | null
          note?: string | null
          option_id?: string | null
          original_seen_at?: string | null
          original_seen_by?: string | null
          placed_option_id?: string | null
          reason?: string | null
          scheme_id: string
          school_id: string
          status?: string
        }
        Update: {
          application_id?: string
          by_rahat?: boolean
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          details?: NonNullable<Json>
          finding?: string | null
          found?: string | null
          id?: string
          kind?: string
          locality_id?: string | null
          locality_typed?: string | null
          note?: string | null
          option_id?: string | null
          original_seen_at?: string | null
          original_seen_by?: string | null
          placed_option_id?: string | null
          reason?: string | null
          scheme_id?: string
          school_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_application_claims_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_application_claims_decided_by_fkey"
            columns: ["decided_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_application_claims_kind_fkey"
            columns: ["kind"]
            isOneToOne: false
            referencedRelation: "entry_criterion_kinds"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "admission_application_claims_locality_id_fkey"
            columns: ["locality_id"]
            isOneToOne: false
            referencedRelation: "entry_localities"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_application_claims_option_id_scheme_id_fkey"
            columns: ["option_id", "scheme_id"]
            isOneToOne: false
            referencedRelation: "entry_criterion_options"
            referencedColumns: ["id", "scheme_id"]
          },
          {
            foreignKeyName: "admission_application_claims_original_seen_by_fkey"
            columns: ["original_seen_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_application_claims_placed_fkey"
            columns: ["placed_option_id", "scheme_id"]
            isOneToOne: false
            referencedRelation: "entry_criterion_options"
            referencedColumns: ["id", "scheme_id"]
          },
          {
            foreignKeyName: "admission_application_claims_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      admission_application_documents: {
        Row: {
          application_id: string
          content_type: string
          id: string
          kind: string
          n: number
          school_id: string
          size_bytes: number
          storage_path: string
          uploaded_at: string
        }
        Insert: {
          application_id: string
          content_type: string
          id?: string
          kind: string
          n: number
          school_id: string
          size_bytes: number
          storage_path: string
          uploaded_at?: string
        }
        Update: {
          application_id?: string
          content_type?: string
          id?: string
          kind?: string
          n?: number
          school_id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_application_documents_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      admission_application_people: {
        Row: {
          application_id: string
          created_at: string
          email: string | null
          for_sign_in: boolean
          full_name: string
          guardian_id: string | null
          guardian_relation: string | null
          id: string
          is_primary: boolean
          phone: string | null
          relation: string
          school_id: string
        }
        Insert: {
          application_id: string
          created_at?: string
          email?: string | null
          for_sign_in?: boolean
          full_name: string
          guardian_id?: string | null
          guardian_relation?: string | null
          id?: string
          is_primary?: boolean
          phone?: string | null
          relation: string
          school_id: string
        }
        Update: {
          application_id?: string
          created_at?: string
          email?: string | null
          for_sign_in?: boolean
          full_name?: string
          guardian_id?: string | null
          guardian_relation?: string | null
          id?: string
          is_primary?: boolean
          phone?: string | null
          relation?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_application_people_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_application_people_guardian_fkey"
            columns: ["guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      admission_access: {
        Row: {
          application_id: string
          code_hash: string
          school_id: string
          set_at: string
        }
        Insert: {
          application_id: string
          code_hash: string
          school_id: string
          set_at?: string
        }
        Update: {
          application_id?: string
          code_hash?: string
          school_id?: string
          set_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_access_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      admission_application_steps: {
        Row: {
          action: string
          application_id: string
          by_staff_id: string | null
          created_at: string
          from_status: string | null
          id: string
          note: string | null
          school_id: string
          to_status: string | null
        }
        Insert: {
          action: string
          application_id: string
          by_staff_id?: string | null
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string | null
          school_id: string
          to_status?: string | null
        }
        Update: {
          action?: string
          application_id?: string
          by_staff_id?: string | null
          created_at?: string
          from_status?: string | null
          id?: string
          note?: string | null
          school_id?: string
          to_status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admission_application_steps_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_application_steps_by_staff_id_fkey"
            columns: ["by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      admission_applications: {
        Row: {
          aadhaar: string | null
          aadhaar_declined: boolean
          address: string
          age_months: number | null
          age_outside_rule: boolean
          apaar_declined: boolean
          apaar_id: string | null
          class_level_id: string
          class_x_board: string | null
          class_x_marks: string | null
          class_x_roll_no: string | null
          created_at: string
          date_of_birth: string
          declared: boolean
          entry_group: string | null
          entry_scheme_id: string | null
          first_name: string
          first_time_in_school: boolean
          gender: string
          id: string
          kind: string
          last_name: string | null
          latest_record: string | null
          locality: string | null
          pen: string | null
          pen_declined: boolean
          pincode: string
          previous_board: string | null
          previous_class: string | null
          previous_result: string | null
          previous_school: string | null
          reference: string
          school_id: string
          session_id: string
          source: string
          status: string
          stream: string | null
          student_id: string | null
          submitted_at: string
          tc_status: string | null
          test_result: string | null
          transfer_reason: string | null
          updated_at: string
        }
        Insert: {
          aadhaar?: string | null
          aadhaar_declined?: boolean
          address: string
          age_months?: number | null
          age_outside_rule?: boolean
          apaar_declined?: boolean
          apaar_id?: string | null
          class_level_id: string
          class_x_board?: string | null
          class_x_marks?: string | null
          class_x_roll_no?: string | null
          created_at?: string
          date_of_birth: string
          declared: boolean
          entry_group?: string | null
          entry_scheme_id?: string | null
          first_name: string
          first_time_in_school: boolean
          gender: string
          id?: string
          kind: string
          last_name?: string | null
          latest_record?: string | null
          locality?: string | null
          pen?: string | null
          pen_declined?: boolean
          pincode: string
          previous_board?: string | null
          previous_class?: string | null
          previous_result?: string | null
          previous_school?: string | null
          reference: string
          school_id: string
          session_id: string
          source?: string
          status: string
          stream?: string | null
          student_id?: string | null
          submitted_at?: string
          tc_status?: string | null
          test_result?: string | null
          transfer_reason?: string | null
          updated_at?: string
        }
        Update: {
          aadhaar?: string | null
          aadhaar_declined?: boolean
          address?: string
          age_months?: number | null
          age_outside_rule?: boolean
          apaar_declined?: boolean
          apaar_id?: string | null
          class_level_id?: string
          class_x_board?: string | null
          class_x_marks?: string | null
          class_x_roll_no?: string | null
          created_at?: string
          date_of_birth?: string
          declared?: boolean
          entry_group?: string | null
          entry_scheme_id?: string | null
          first_name?: string
          first_time_in_school?: boolean
          gender?: string
          id?: string
          kind?: string
          last_name?: string | null
          latest_record?: string | null
          locality?: string | null
          pen?: string | null
          pen_declined?: boolean
          pincode?: string
          previous_board?: string | null
          previous_class?: string | null
          previous_result?: string | null
          previous_school?: string | null
          reference?: string
          school_id?: string
          session_id?: string
          source?: string
          status?: string
          stream?: string | null
          student_id?: string | null
          submitted_at?: string
          tc_status?: string | null
          test_result?: string | null
          transfer_reason?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_applications_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_applications_entry_scheme_fkey"
            columns: ["entry_scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_applications_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_applications_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_applications_student_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      admission_class_settings: {
        Row: {
          class_level_id: string
          created_at: string
          id: string
          offered: boolean
          school_id: string
          seats_offered: number | null
          session_id: string
          streams: string[] | null
          transfer_only: boolean | null
          updated_at: string
          updated_by: string | null
          waiting_list_only: boolean
        }
        Insert: {
          class_level_id: string
          created_at?: string
          id?: string
          offered?: boolean
          school_id: string
          seats_offered?: number | null
          session_id: string
          streams?: string[] | null
          transfer_only?: boolean | null
          updated_at?: string
          updated_by?: string | null
          waiting_list_only?: boolean
        }
        Update: {
          class_level_id?: string
          created_at?: string
          id?: string
          offered?: boolean
          school_id?: string
          seats_offered?: number | null
          session_id?: string
          streams?: string[] | null
          transfer_only?: boolean | null
          updated_at?: string
          updated_by?: string | null
          waiting_list_only?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "admission_class_settings_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_class_settings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_class_settings_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_class_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      admission_questions: {
        Row: {
          answer: string | null
          answer_emailed: boolean | null
          answered_at: string | null
          answered_by: string | null
          application_id: string
          asked_at: string
          id: string
          question: string
          round: string
          school_id: string
        }
        Insert: {
          answer?: string | null
          answer_emailed?: boolean | null
          answered_at?: string | null
          answered_by?: string | null
          application_id: string
          asked_at?: string
          id?: string
          question: string
          round: string
          school_id: string
        }
        Update: {
          answer?: string | null
          answer_emailed?: boolean | null
          answered_at?: string | null
          answered_by?: string | null
          application_id?: string
          asked_at?: string
          id?: string
          question?: string
          round?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "admission_questions_answered_by_fkey"
            columns: ["answered_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_questions_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      admission_session_settings: {
        Row: {
          created_at: string
          id: string
          note_for_parents: string | null
          school_id: string
          session_id: string
          taking_applications: boolean
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          note_for_parents?: string | null
          school_id: string
          session_id: string
          taking_applications?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          note_for_parents?: string | null
          school_id?: string
          session_id?: string
          taking_applications?: boolean
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "admission_session_settings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "admission_session_settings_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "admission_session_settings_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      assessment_releases: {
        Row: {
          assessment_id: string
          at: string
          by_staff: string | null
          id: string
          school_id: string
          seq: number
          step: string
        }
        Insert: {
          assessment_id: string
          at?: string
          by_staff?: string | null
          id?: string
          school_id: string
          seq?: never
          step: string
        }
        Update: {
          assessment_id?: string
          at?: string
          by_staff?: string | null
          id?: string
          school_id?: string
          seq?: never
          step?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessment_releases_assessment_id_school_id_fkey"
            columns: ["assessment_id", "school_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "assessment_releases_by_staff_fkey"
            columns: ["by_staff"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessment_releases_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      assessments: {
        Row: {
          archived_at: string | null
          component: string | null
          conducted_on: string
          created_at: string
          grading: string
          id: string
          marks_due_on: string | null
          max_marks: number
          name: string
          published_at: string | null
          published_by: string | null
          school_id: string
          session_id: string
          shared_by: string | null
          shared_with_parents_at: string | null
          teaching_group_id: string
          term_id: string | null
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          component?: string | null
          conducted_on: string
          created_at?: string
          grading?: string
          id?: string
          marks_due_on?: string | null
          max_marks: number
          name: string
          published_at?: string | null
          published_by?: string | null
          school_id: string
          session_id: string
          shared_by?: string | null
          shared_with_parents_at?: string | null
          teaching_group_id: string
          term_id?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          component?: string | null
          conducted_on?: string
          created_at?: string
          grading?: string
          id?: string
          marks_due_on?: string | null
          max_marks?: number
          name?: string
          published_at?: string | null
          published_by?: string | null
          school_id?: string
          session_id?: string
          shared_by?: string | null
          shared_with_parents_at?: string | null
          teaching_group_id?: string
          term_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessments_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_shared_by_fkey"
            columns: ["shared_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assessments_teaching_group_id_session_id_school_id_fkey"
            columns: ["teaching_group_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "session_id", "school_id"]
          },
          {
            foreignKeyName: "assessments_term_id_session_id_school_id_fkey"
            columns: ["term_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "session_terms"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      attendance: {
        Row: {
          created_at: string
          day: string
          id: string
          marked_at: string | null
          marked_by: string | null
          notes: string | null
          school_id: string
          section_id: string
          session_id: string
          slot: string
          status: string
          student_id: string
          teaching_group_id: string | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          day: string
          id?: string
          marked_at?: string | null
          marked_by?: string | null
          notes?: string | null
          school_id: string
          section_id: string
          session_id: string
          slot?: string
          status: string
          student_id: string
          teaching_group_id?: string | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          day?: string
          id?: string
          marked_at?: string | null
          marked_by?: string | null
          notes?: string | null
          school_id?: string
          section_id?: string
          session_id?: string
          slot?: string
          status?: string
          student_id?: string
          teaching_group_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_marked_by_fkey"
            columns: ["marked_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_section_id_session_id_school_id_fkey"
            columns: ["section_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "session_id", "school_id"]
          },
          {
            foreignKeyName: "attendance_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_teaching_group_id_session_id_school_id_fkey"
            columns: ["teaching_group_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      attendance_rules: {
        Row: {
          class_level_id: string
          close_days: number
          counted_until: string | null
          created_at: string
          created_by: string | null
          id: string
          min_percent: number
          removed_at: string | null
          removed_by: string | null
          school_id: string
          session_id: string
          set_by: string
          source: string | null
        }
        Insert: {
          class_level_id: string
          close_days?: number
          counted_until?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          min_percent: number
          removed_at?: string | null
          removed_by?: string | null
          school_id: string
          session_id: string
          set_by: string
          source?: string | null
        }
        Update: {
          class_level_id?: string
          close_days?: number
          counted_until?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          min_percent?: number
          removed_at?: string | null
          removed_by?: string | null
          school_id?: string
          session_id?: string
          set_by?: string
          source?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_rules_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_rules_created_by_school_id_fkey"
            columns: ["created_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_rules_removed_by_school_id_fkey"
            columns: ["removed_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_rules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_rules_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      attendance_warnings: {
        Row: {
          band: string
          id: string
          marked_days: number
          present_days: number
          request_id: string | null
          rule_id: string
          school_id: string
          sent_at: string
          sent_by_name: string
          sent_by_staff_id: string | null
          sent_by_user_id: string | null
          student_id: string
          told_another_way: string | null
        }
        Insert: {
          band: string
          id?: string
          marked_days: number
          present_days: number
          request_id?: string | null
          rule_id: string
          school_id: string
          sent_at?: string
          sent_by_name: string
          sent_by_staff_id?: string | null
          sent_by_user_id?: string | null
          student_id: string
          told_another_way?: string | null
        }
        Update: {
          band?: string
          id?: string
          marked_days?: number
          present_days?: number
          request_id?: string | null
          rule_id?: string
          school_id?: string
          sent_at?: string
          sent_by_name?: string
          sent_by_staff_id?: string | null
          sent_by_user_id?: string | null
          student_id?: string
          told_another_way?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_warnings_request_id_school_id_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_warnings_rule_id_school_id_fkey"
            columns: ["rule_id", "school_id"]
            isOneToOne: false
            referencedRelation: "attendance_rules"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_warnings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_warnings_sent_by_staff_id_school_id_fkey"
            columns: ["sent_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_warnings_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      board_checks: {
        Row: {
          board: string
          checked_at: string
          etag: string | null
          id: string
          new_circulars: number
          outcome: string
          reason: string | null
        }
        Insert: {
          board: string
          checked_at?: string
          etag?: string | null
          id?: string
          new_circulars?: number
          outcome: string
          reason?: string | null
        }
        Update: {
          board?: string
          checked_at?: string
          etag?: string | null
          id?: string
          new_circulars?: number
          outcome?: string
          reason?: string | null
        }
        Relationships: []
      }
      board_circular_readings: {
        Row: {
          about_assessment: boolean
          act_by: string | null
          action: string
          circular_id: string
          every_class: boolean
          id: string
          judgments: Json
          model: string
          read_at: string
          stages: string[]
          summary: string
        }
        Insert: {
          about_assessment: boolean
          act_by?: string | null
          action: string
          circular_id: string
          every_class: boolean
          id?: string
          judgments?: Json
          model: string
          read_at?: string
          stages?: string[]
          summary: string
        }
        Update: {
          about_assessment?: boolean
          act_by?: string | null
          action?: string
          circular_id?: string
          every_class?: boolean
          id?: string
          judgments?: Json
          model?: string
          read_at?: string
          stages?: string[]
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "board_circular_readings_circular_id_fkey"
            columns: ["circular_id"]
            isOneToOne: false
            referencedRelation: "board_circulars"
            referencedColumns: ["id"]
          },
        ]
      }
      board_circulars: {
        Row: {
          board: string
          file_bytes: number | null
          file_path: string | null
          file_sha256: string | null
          found_at: string
          id: string
          published_on: string | null
          source_url: string
          title: string
        }
        Insert: {
          board: string
          file_bytes?: number | null
          file_path?: string | null
          file_sha256?: string | null
          found_at?: string
          id?: string
          published_on?: string | null
          source_url: string
          title: string
        }
        Update: {
          board?: string
          file_bytes?: number | null
          file_path?: string | null
          file_sha256?: string | null
          found_at?: string
          id?: string
          published_on?: string | null
          source_url?: string
          title?: string
        }
        Relationships: []
      }
      bus_answers: {
        Row: {
          about: string | null
          answer: string | null
          at: string
          by_name: string
          by_staff_id: string | null
          id: string
          mark_id: string
          not_known: boolean
          school_id: string
          student_id: string | null
        }
        Insert: {
          about?: string | null
          answer?: string | null
          at?: string
          by_name: string
          by_staff_id?: string | null
          id?: string
          mark_id: string
          not_known?: boolean
          school_id: string
          student_id?: string | null
        }
        Update: {
          about?: string | null
          answer?: string | null
          at?: string
          by_name?: string
          by_staff_id?: string | null
          id?: string
          mark_id?: string
          not_known?: boolean
          school_id?: string
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bus_answers_by_staff_id_school_id_fkey"
            columns: ["by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_answers_mark_id_school_id_fkey"
            columns: ["mark_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_marks"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_answers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_answers_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_changes: {
        Row: {
          becomes: Json
          bus_id: string | null
          changed_at: string
          changed_by: string | null
          id: string
          reason: string | null
          route_id: string | null
          school_id: string
          stop_id: string | null
          student_id: string | null
          valid_from: string | null
          valid_to: string | null
          was: Json
          what: string
        }
        Insert: {
          becomes: Json
          bus_id?: string | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          reason?: string | null
          route_id?: string | null
          school_id: string
          stop_id?: string | null
          student_id?: string | null
          valid_from?: string | null
          valid_to?: string | null
          was: Json
          what: string
        }
        Update: {
          becomes?: Json
          bus_id?: string | null
          changed_at?: string
          changed_by?: string | null
          id?: string
          reason?: string | null
          route_id?: string | null
          school_id?: string
          stop_id?: string | null
          student_id?: string | null
          valid_from?: string | null
          valid_to?: string | null
          was?: Json
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_changes_bus_id_school_id_fkey"
            columns: ["bus_id", "school_id"]
            isOneToOne: false
            referencedRelation: "buses"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_changes_changed_by_school_id_fkey"
            columns: ["changed_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_changes_route_id_school_id_fkey"
            columns: ["route_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_routes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_changes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_changes_stop_id_school_id_fkey"
            columns: ["stop_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_stops"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_changes_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_crew: {
        Row: {
          bus_id: string
          created_at: string
          id: string
          job: string
          school_id: string
          staff_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          bus_id: string
          created_at?: string
          id?: string
          job: string
          school_id: string
          staff_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          bus_id?: string
          created_at?: string
          id?: string
          job?: string
          school_id?: string
          staff_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bus_crew_bus_id_school_id_fkey"
            columns: ["bus_id", "school_id"]
            isOneToOne: false
            referencedRelation: "buses"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_crew_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_crew_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_journeys: {
        Row: {
          answered: Json
          bus: string
          bus_id: string
          finished_at: string | null
          finished_by_name: string | null
          finished_by_staff_id: string | null
          id: string
          left_at: string | null
          on_day: string
          route: string
          route_id: string
          school_id: string
          started_at: string
          started_by_name: string
          started_by_staff_id: string | null
          trip: string
        }
        Insert: {
          answered?: Json
          bus: string
          bus_id: string
          finished_at?: string | null
          finished_by_name?: string | null
          finished_by_staff_id?: string | null
          id?: string
          left_at?: string | null
          on_day: string
          route: string
          route_id: string
          school_id: string
          started_at: string
          started_by_name: string
          started_by_staff_id?: string | null
          trip: string
        }
        Update: {
          answered?: Json
          bus?: string
          bus_id?: string
          finished_at?: string | null
          finished_by_name?: string | null
          finished_by_staff_id?: string | null
          id?: string
          left_at?: string | null
          on_day?: string
          route?: string
          route_id?: string
          school_id?: string
          started_at?: string
          started_by_name?: string
          started_by_staff_id?: string | null
          trip?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_journeys_bus_id_school_id_fkey"
            columns: ["bus_id", "school_id"]
            isOneToOne: false
            referencedRelation: "buses"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_journeys_finished_by_staff_id_school_id_fkey"
            columns: ["finished_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_journeys_route_id_school_id_fkey"
            columns: ["route_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_routes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_journeys_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_journeys_started_by_staff_id_school_id_fkey"
            columns: ["started_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_marks: {
        Row: {
          at: string
          at_other_stop: boolean
          by_name: string
          by_staff_id: string | null
          id: string
          journey_id: string
          note: string | null
          passenger_id: string
          saved_at: string
          school_id: string
          seq: number
          stop: string | null
          stop_id: string | null
          student_id: string | null
          to_check: string | null
          to_guardian_id: string | null
          to_name: string | null
          to_person_id: string | null
          to_relation: string | null
          undone_at: string | null
          undone_by_name: string | null
          undone_by_staff_id: string | null
          what: string
        }
        Insert: {
          at: string
          at_other_stop?: boolean
          by_name: string
          by_staff_id?: string | null
          id: string
          journey_id: string
          note?: string | null
          passenger_id: string
          saved_at?: string
          school_id: string
          seq?: never
          stop?: string | null
          stop_id?: string | null
          student_id?: string | null
          to_check?: string | null
          to_guardian_id?: string | null
          to_name?: string | null
          to_person_id?: string | null
          to_relation?: string | null
          undone_at?: string | null
          undone_by_name?: string | null
          undone_by_staff_id?: string | null
          what: string
        }
        Update: {
          at?: string
          at_other_stop?: boolean
          by_name?: string
          by_staff_id?: string | null
          id?: string
          journey_id?: string
          note?: string | null
          passenger_id?: string
          saved_at?: string
          school_id?: string
          seq?: never
          stop?: string | null
          stop_id?: string | null
          student_id?: string | null
          to_check?: string | null
          to_guardian_id?: string | null
          to_name?: string | null
          to_person_id?: string | null
          to_relation?: string | null
          undone_at?: string | null
          undone_by_name?: string | null
          undone_by_staff_id?: string | null
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_marks_by_staff_id_school_id_fkey"
            columns: ["by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_marks_journey_id_school_id_fkey"
            columns: ["journey_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_journeys"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_marks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_marks_stop_id_school_id_fkey"
            columns: ["stop_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_stops"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_marks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_marks_to_guardian_id_school_id_fkey"
            columns: ["to_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_marks_to_person_id_fkey"
            columns: ["to_person_id"]
            isOneToOne: false
            referencedRelation: "early_collection_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_marks_undone_by_staff_id_school_id_fkey"
            columns: ["undone_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_message_children: {
        Row: {
          message_id: string
          school_id: string
          stop: string | null
          stop_at: string | null
          student_id: string
        }
        Insert: {
          message_id: string
          school_id: string
          stop?: string | null
          stop_at?: string | null
          student_id: string
        }
        Update: {
          message_id?: string
          school_id?: string
          stop?: string | null
          stop_at?: string | null
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_message_children_message_id_school_id_fkey"
            columns: ["message_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_messages"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_message_children_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_message_children_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_messages: {
        Row: {
          answers_id: string | null
          at: string
          bus: string
          bus_id: string
          by_job: string
          by_name: string
          by_staff_id: string | null
          child_name: string | null
          driver_staff_id: string | null
          id: string
          marshal_staff_id: string | null
          minutes: number | null
          note: string | null
          on_day: string
          route_id: string
          saved_at: string
          school_id: string
          seq: number
          student_id: string | null
          trip: string
          what: string
        }
        Insert: {
          answers_id?: string | null
          at: string
          bus: string
          bus_id: string
          by_job: string
          by_name: string
          by_staff_id?: string | null
          child_name?: string | null
          driver_staff_id?: string | null
          id: string
          marshal_staff_id?: string | null
          minutes?: number | null
          note?: string | null
          on_day: string
          route_id: string
          saved_at?: string
          school_id: string
          seq?: never
          student_id?: string | null
          trip: string
          what: string
        }
        Update: {
          answers_id?: string | null
          at?: string
          bus?: string
          bus_id?: string
          by_job?: string
          by_name?: string
          by_staff_id?: string | null
          child_name?: string | null
          driver_staff_id?: string | null
          id?: string
          marshal_staff_id?: string | null
          minutes?: number | null
          note?: string | null
          on_day?: string
          route_id?: string
          saved_at?: string
          school_id?: string
          seq?: never
          student_id?: string | null
          trip?: string
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_messages_answers_id_school_id_fkey"
            columns: ["answers_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_messages"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_bus_id_school_id_fkey"
            columns: ["bus_id", "school_id"]
            isOneToOne: false
            referencedRelation: "buses"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_by_staff_id_school_id_fkey"
            columns: ["by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_driver_staff_id_school_id_fkey"
            columns: ["driver_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_marshal_staff_id_school_id_fkey"
            columns: ["marshal_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_route_id_school_id_fkey"
            columns: ["route_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_routes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_messages_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_messages_not_saved: {
        Row: {
          answer: string
          answered_at: string
          id: string
          route_id: string
          school_id: string
        }
        Insert: {
          answer: string
          answered_at?: string
          id: string
          route_id: string
          school_id: string
        }
        Update: {
          answer?: string
          answered_at?: string
          id?: string
          route_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_messages_not_saved_route_id_school_id_fkey"
            columns: ["route_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_routes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_messages_not_saved_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      bus_not_riding: {
        Row: {
          id: string
          on_day: string
          school_id: string
          student_id: string
          taken_back_at: string | null
          taken_back_by_guardian_id: string | null
          taken_back_by_name: string | null
          taken_back_by_staff_id: string | null
          told_at: string
          told_by_guardian_id: string | null
          told_by_name: string
          told_by_side: string
          told_by_staff_id: string | null
          trip: string
        }
        Insert: {
          id?: string
          on_day: string
          school_id: string
          student_id: string
          taken_back_at?: string | null
          taken_back_by_guardian_id?: string | null
          taken_back_by_name?: string | null
          taken_back_by_staff_id?: string | null
          told_at?: string
          told_by_guardian_id?: string | null
          told_by_name: string
          told_by_side: string
          told_by_staff_id?: string | null
          trip: string
        }
        Update: {
          id?: string
          on_day?: string
          school_id?: string
          student_id?: string
          taken_back_at?: string | null
          taken_back_by_guardian_id?: string | null
          taken_back_by_name?: string | null
          taken_back_by_staff_id?: string | null
          told_at?: string
          told_by_guardian_id?: string | null
          told_by_name?: string
          told_by_side?: string
          told_by_staff_id?: string | null
          trip?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_not_riding_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_not_riding_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_not_riding_taken_back_by_guardian_id_school_id_fkey"
            columns: ["taken_back_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_not_riding_taken_back_by_staff_id_school_id_fkey"
            columns: ["taken_back_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_not_riding_told_by_guardian_id_school_id_fkey"
            columns: ["told_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_not_riding_told_by_staff_id_school_id_fkey"
            columns: ["told_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_places: {
        Row: {
          created_at: string
          id: string
          school_id: string
          stop_id: string
          student_id: string
          trip: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          school_id: string
          stop_id: string
          student_id: string
          trip: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          school_id?: string
          stop_id?: string
          student_id?: string
          trip?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bus_places_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_places_stop_id_school_id_fkey"
            columns: ["stop_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_stops"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_places_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_ride_changes: {
        Row: {
          becomes: Json | null
          changed_at: string
          id: string
          reason: string | null
          school_id: string
          student_id: string
          was: Json
        }
        Insert: {
          becomes?: Json | null
          changed_at?: string
          id?: string
          reason?: string | null
          school_id: string
          student_id: string
          was: Json
        }
        Update: {
          becomes?: Json | null
          changed_at?: string
          id?: string
          reason?: string | null
          school_id?: string
          student_id?: string
          was?: Json
        }
        Relationships: [
          {
            foreignKeyName: "bus_ride_changes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_ride_changes_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_route_buses: {
        Row: {
          bus_id: string
          created_at: string
          id: string
          route_id: string
          school_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          bus_id: string
          created_at?: string
          id?: string
          route_id: string
          school_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          bus_id?: string
          created_at?: string
          id?: string
          route_id?: string
          school_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bus_route_buses_bus_id_school_id_fkey"
            columns: ["bus_id", "school_id"]
            isOneToOne: false
            referencedRelation: "buses"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_route_buses_route_id_school_id_fkey"
            columns: ["route_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_routes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_route_buses_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      bus_routes: {
        Row: {
          created_at: string
          id: string
          name: string
          removed_at: string | null
          school_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          removed_at?: string | null
          school_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          removed_at?: string | null
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_routes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      bus_stop_times: {
        Row: {
          at: string
          created_at: string
          id: string
          school_id: string
          stop_id: string
          trip: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          at: string
          created_at?: string
          id?: string
          school_id: string
          stop_id: string
          trip: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          at?: string
          created_at?: string
          id?: string
          school_id?: string
          stop_id?: string
          trip?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "bus_stop_times_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "bus_stop_times_stop_id_school_id_fkey"
            columns: ["stop_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_stops"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      bus_stops: {
        Row: {
          created_at: string
          id: string
          name: string
          removed_at: string | null
          route_id: string
          school_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          removed_at?: string | null
          route_id: string
          school_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          removed_at?: string | null
          route_id?: string
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "bus_stops_route_id_school_id_fkey"
            columns: ["route_id", "school_id"]
            isOneToOne: false
            referencedRelation: "bus_routes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "bus_stops_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      buses: {
        Row: {
          created_at: string
          id: string
          name: string
          number_plate: string | null
          removed_at: string | null
          school_id: string
          seats: number
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          number_plate?: string | null
          removed_at?: string | null
          school_id: string
          seats: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          number_plate?: string | null
          removed_at?: string | null
          school_id?: string
          seats?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "buses_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_announcements: {
        Row: {
          created_at: string
          created_by: string | null
          day_id: string
          id: string
          school_id: string
          session_id: string
          what: string
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          day_id: string
          id?: string
          school_id: string
          session_id: string
          what: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          day_id?: string
          id?: string
          school_id?: string
          session_id?: string
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_announcements_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_announcements_day_id_school_id_fkey"
            columns: ["day_id", "school_id"]
            isOneToOne: false
            referencedRelation: "calendar_days"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "calendar_announcements_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_announcements_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      calendar_day_classes: {
        Row: {
          class_level_id: string
          day_id: string
          school_id: string
        }
        Insert: {
          class_level_id: string
          day_id: string
          school_id: string
        }
        Update: {
          class_level_id?: string
          day_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_day_classes_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "calendar_day_classes_day_id_school_id_fkey"
            columns: ["day_id", "school_id"]
            isOneToOne: false
            referencedRelation: "calendar_days"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      calendar_days: {
        Row: {
          created_at: string
          created_by: string | null
          ends_on: string
          id: string
          kind: string
          marks_due_on: string | null
          name: string
          removed_at: string | null
          removed_by: string | null
          replaces_id: string | null
          school_id: string
          session_id: string
          source_file_id: string | null
          starts_on: string
          whole_school: boolean
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          ends_on: string
          id?: string
          kind: string
          marks_due_on?: string | null
          name: string
          removed_at?: string | null
          removed_by?: string | null
          replaces_id?: string | null
          school_id: string
          session_id: string
          source_file_id?: string | null
          starts_on: string
          whole_school: boolean
        }
        Update: {
          created_at?: string
          created_by?: string | null
          ends_on?: string
          id?: string
          kind?: string
          marks_due_on?: string | null
          name?: string
          removed_at?: string | null
          removed_by?: string | null
          replaces_id?: string | null
          school_id?: string
          session_id?: string
          source_file_id?: string | null
          starts_on?: string
          whole_school?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "calendar_days_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_days_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_days_replaces_id_school_id_fkey"
            columns: ["replaces_id", "school_id"]
            isOneToOne: false
            referencedRelation: "calendar_days"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "calendar_days_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_days_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      calendar_files: {
        Row: {
          content_type: string
          erase_tries: number
          erased_at: string | null
          erasing_since: string | null
          file_id: string
          id: string
          n: number
          school_id: string
          session_id: string
          sha256: string | null
          size_bytes: number
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          content_type: string
          erase_tries?: number
          erased_at?: string | null
          erasing_since?: string | null
          file_id: string
          id?: string
          n: number
          school_id: string
          session_id: string
          sha256?: string | null
          size_bytes: number
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          content_type?: string
          erase_tries?: number
          erased_at?: string | null
          erasing_since?: string | null
          file_id?: string
          id?: string
          n?: number
          school_id?: string
          session_id?: string
          sha256?: string | null
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "calendar_files_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_files_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "calendar_files_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      calendar_weeks: {
        Row: {
          class_level_id: string | null
          created_at: string
          created_by: string | null
          id: string
          removed_at: string | null
          removed_by: string | null
          saturdays: string
          school_id: string
          session_id: string
        }
        Insert: {
          class_level_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          saturdays: string
          school_id: string
          session_id: string
        }
        Update: {
          class_level_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          removed_at?: string | null
          removed_by?: string | null
          saturdays?: string
          school_id?: string
          session_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "calendar_weeks_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "calendar_weeks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_weeks_removed_by_fkey"
            columns: ["removed_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_weeks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "calendar_weeks_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      case_applications: {
        Row: {
          added_at: string
          added_by: string | null
          case_id: string
          counted: Json | null
          id: string
          plan_id: string
          put_back_at: string | null
          put_back_by: string | null
          school_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          case_id: string
          counted?: Json | null
          id?: string
          plan_id: string
          put_back_at?: string | null
          put_back_by?: string | null
          school_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          case_id?: string
          counted?: Json | null
          id?: string
          plan_id?: string
          put_back_at?: string | null
          put_back_by?: string | null
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_applications_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_applications_plan_id_case_id_fkey"
            columns: ["plan_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_plans"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_applied_changes: {
        Row: {
          added_at: string
          added_by: string | null
          after: Json | null
          application_id: string
          before: Json | null
          case_id: string
          id: string
          position: number
          put_back: string | null
          put_back_why: string | null
          row_key: NonNullable<Json>
          school_id: string
          summary: string
          table_name: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          after?: Json | null
          application_id: string
          before?: Json | null
          case_id: string
          id?: string
          position: number
          put_back?: string | null
          put_back_why?: string | null
          row_key: NonNullable<Json>
          school_id: string
          summary: string
          table_name: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          after?: Json | null
          application_id?: string
          before?: Json | null
          case_id?: string
          id?: string
          position?: number
          put_back?: string | null
          put_back_why?: string | null
          row_key?: NonNullable<Json>
          school_id?: string
          summary?: string
          table_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_applied_changes_application_id_case_id_fkey"
            columns: ["application_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_applications"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_applied_changes_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      case_contradiction_findings: {
        Row: {
          case_id: string
          contradiction_id: string
          finding_id: string
          school_id: string
        }
        Insert: {
          case_id: string
          contradiction_id: string
          finding_id: string
          school_id: string
        }
        Update: {
          case_id?: string
          contradiction_id?: string
          finding_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_contradiction_findings_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_contradiction_findings_contradiction_id_case_id_fkey"
            columns: ["contradiction_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_contradictions"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_contradiction_findings_finding_id_case_id_fkey"
            columns: ["finding_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_findings"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_contradictions: {
        Row: {
          added_at: string
          added_by: string | null
          case_id: string
          chosen_at: string | null
          chosen_finding_id: string | null
          id: string
          night_id: string | null
          school_id: string
          what: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          case_id: string
          chosen_at?: string | null
          chosen_finding_id?: string | null
          id?: string
          night_id?: string | null
          school_id: string
          what: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          case_id?: string
          chosen_at?: string | null
          chosen_finding_id?: string | null
          id?: string
          night_id?: string | null
          school_id?: string
          what?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_contradictions_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_contradictions_chosen_finding_id_case_id_fkey"
            columns: ["chosen_finding_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_findings"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_contradictions_night_id_case_id_fkey"
            columns: ["night_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_nights"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_email_questions: {
        Row: {
          added_at: string
          approved_at: string | null
          case_id: string
          email_id: string
          question_id: string
          school_id: string
        }
        Insert: {
          added_at?: string
          approved_at?: string | null
          case_id: string
          email_id: string
          question_id: string
          school_id: string
        }
        Update: {
          added_at?: string
          approved_at?: string | null
          case_id?: string
          email_id?: string
          question_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_email_questions_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_email_questions_email_id_case_id_fkey"
            columns: ["email_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_emails"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_email_questions_question_id_case_id_fkey"
            columns: ["question_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_questions"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_emails: {
        Row: {
          added_at: string
          added_by: string | null
          asked_by: string | null
          body: string
          case_id: string
          failed_at: string | null
          failed_why: string | null
          first: boolean
          id: string
          person_id: string
          provider_id: string | null
          reply_token: string
          school_id: string
          sent_at: string | null
          subject: string
          to_address: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          asked_by?: string | null
          body: string
          case_id: string
          failed_at?: string | null
          failed_why?: string | null
          first: boolean
          id?: string
          person_id: string
          provider_id?: string | null
          reply_token?: string
          school_id: string
          sent_at?: string | null
          subject: string
          to_address: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          asked_by?: string | null
          body?: string
          case_id?: string
          failed_at?: string | null
          failed_why?: string | null
          first?: boolean
          id?: string
          person_id?: string
          provider_id?: string | null
          reply_token?: string
          school_id?: string
          sent_at?: string | null
          subject?: string
          to_address?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_emails_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_emails_person_id_case_id_fkey"
            columns: ["person_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_people"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_files: {
        Row: {
          added_at: string
          added_by: string | null
          case_id: string
          content_type: string
          file_id: string
          original_name: string
          part_no: number | null
          proposal_id: string | null
          role: string | null
          school_id: string
          sha256: string
          size_bytes: number
          source_id: string | null
          storage_path: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          case_id: string
          content_type: string
          file_id: string
          original_name: string
          part_no?: number | null
          proposal_id?: string | null
          role?: string | null
          school_id: string
          sha256: string
          size_bytes: number
          source_id?: string | null
          storage_path: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          case_id?: string
          content_type?: string
          file_id?: string
          original_name?: string
          part_no?: number | null
          proposal_id?: string | null
          role?: string | null
          school_id?: string
          sha256?: string
          size_bytes?: number
          source_id?: string | null
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_files_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_files_proposal_id_case_id_fkey"
            columns: ["proposal_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_proposals"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_files_source_id_case_id_fkey"
            columns: ["source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_findings: {
        Row: {
          added_at: string
          added_by: string | null
          case_id: string
          corrected_at: string | null
          corrected_by: string | null
          for_code: string | null
          for_kind: string | null
          gap_why: string | null
          id: string
          kind: string
          library_found: string | null
          library_mark: string | null
          library_marked_at: string | null
          library_marked_by: string | null
          night_id: string | null
          outcome: string | null
          owner_answer: string | null
          page: number | null
          place: string | null
          procedure_name: string | null
          procedure_steps: string | null
          read_kind: string
          read_sentence: string
          same_as: string | null
          school_id: string
          sentence: string
          source_id: string
          struck_at: string | null
          struck_by: string | null
          unsure: string | null
          words: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          case_id: string
          corrected_at?: string | null
          corrected_by?: string | null
          for_code?: string | null
          for_kind?: string | null
          gap_why?: string | null
          id?: string
          kind: string
          library_found?: string | null
          library_mark?: string | null
          library_marked_at?: string | null
          library_marked_by?: string | null
          night_id?: string | null
          outcome?: string | null
          owner_answer?: string | null
          page?: number | null
          place?: string | null
          procedure_name?: string | null
          procedure_steps?: string | null
          read_kind: string
          read_sentence: string
          same_as?: string | null
          school_id: string
          sentence: string
          source_id: string
          struck_at?: string | null
          struck_by?: string | null
          unsure?: string | null
          words?: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          case_id?: string
          corrected_at?: string | null
          corrected_by?: string | null
          for_code?: string | null
          for_kind?: string | null
          gap_why?: string | null
          id?: string
          kind?: string
          library_found?: string | null
          library_mark?: string | null
          library_marked_at?: string | null
          library_marked_by?: string | null
          night_id?: string | null
          outcome?: string | null
          owner_answer?: string | null
          page?: number | null
          place?: string | null
          procedure_name?: string | null
          procedure_steps?: string | null
          read_kind?: string
          read_sentence?: string
          same_as?: string | null
          school_id?: string
          sentence?: string
          source_id?: string
          struck_at?: string | null
          struck_by?: string | null
          unsure?: string | null
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_findings_for_kind_fkey"
            columns: ["for_kind", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_kinds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_findings_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_findings_night_id_case_id_fkey"
            columns: ["night_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_nights"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_findings_same_as_case_id_fkey"
            columns: ["same_as", "case_id"]
            isOneToOne: false
            referencedRelation: "case_findings"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_findings_source_id_case_id_fkey"
            columns: ["source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_mail_received: {
        Row: {
          added_at: string
          case_id: string | null
          email_id: string | null
          from_address: string
          id: string
          provider_email_id: string
          received_at: string
          school_id: string | null
          source_id: string | null
          state: string
          subject: string | null
          to_address: string
        }
        Insert: {
          added_at?: string
          case_id?: string | null
          email_id?: string | null
          from_address: string
          id?: string
          provider_email_id: string
          received_at: string
          school_id?: string | null
          source_id?: string | null
          state: string
          subject?: string | null
          to_address: string
        }
        Update: {
          added_at?: string
          case_id?: string | null
          email_id?: string | null
          from_address?: string
          id?: string
          provider_email_id?: string
          received_at?: string
          school_id?: string | null
          source_id?: string | null
          state?: string
          subject?: string | null
          to_address?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_mail_received_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_mail_received_email_id_case_id_fkey"
            columns: ["email_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_emails"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_mail_received_source_id_case_id_fkey"
            columns: ["source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_night_runs: {
        Row: {
          attempts: number
          batch_id: string | null
          case_id: string
          ended_at: string | null
          id: string
          in_batch: boolean | null
          input_tokens: number | null
          model: string | null
          night: NonNullable<Json>
          night_id: string | null
          night_on: string
          output_tokens: number | null
          reason: string | null
          school_id: string
          sent_at: string
          state: string
        }
        Insert: {
          attempts?: number
          batch_id?: string | null
          case_id: string
          ended_at?: string | null
          id?: string
          in_batch?: boolean | null
          input_tokens?: number | null
          model?: string | null
          night: NonNullable<Json>
          night_id?: string | null
          night_on: string
          output_tokens?: number | null
          reason?: string | null
          school_id: string
          sent_at?: string
          state?: string
        }
        Update: {
          attempts?: number
          batch_id?: string | null
          case_id?: string
          ended_at?: string | null
          id?: string
          in_batch?: boolean | null
          input_tokens?: number | null
          model?: string | null
          night?: NonNullable<Json>
          night_id?: string | null
          night_on?: string
          output_tokens?: number | null
          reason?: string | null
          school_id?: string
          sent_at?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_night_runs_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_night_runs_night_id_case_id_fkey"
            columns: ["night_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_nights"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_nights: {
        Row: {
          added_at: string
          added_by: string | null
          brief: NonNullable<Json>
          case_id: string
          id: string
          input_tokens: number | null
          model: string | null
          night_on: string
          output_tokens: number | null
          school_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          brief: NonNullable<Json>
          case_id: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          night_on: string
          output_tokens?: number | null
          school_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          brief?: NonNullable<Json>
          case_id?: string
          id?: string
          input_tokens?: number | null
          model?: string | null
          night_on?: string
          output_tokens?: number | null
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_nights_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      case_people: {
        Row: {
          added_at: string
          added_by: string | null
          case_id: string
          email: string | null
          full_name: string
          id: string
          is_head: boolean
          removed_at: string | null
          removed_by: string | null
          role: string
          role_plural: string | null
          school_id: string
          stopped_at: string | null
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          case_id: string
          email?: string | null
          full_name: string
          id?: string
          is_head?: boolean
          removed_at?: string | null
          removed_by?: string | null
          role: string
          role_plural?: string | null
          school_id: string
          stopped_at?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          case_id?: string
          email?: string | null
          full_name?: string
          id?: string
          is_head?: boolean
          removed_at?: string | null
          removed_by?: string | null
          role?: string
          role_plural?: string | null
          school_id?: string
          stopped_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_people_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      case_plans: {
        Row: {
          added_at: string
          added_by: string | null
          body: NonNullable<Json>
          case_id: string
          checked_at: string | null
          checked_by: string | null
          go_ahead_at: string | null
          go_ahead_by: string | null
          go_ahead_from: string | null
          id: string
          school_id: string
          version_no: number
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          body: NonNullable<Json>
          case_id: string
          checked_at?: string | null
          checked_by?: string | null
          go_ahead_at?: string | null
          go_ahead_by?: string | null
          go_ahead_from?: string | null
          id?: string
          school_id: string
          version_no: number
        }
        Update: {
          added_at?: string
          added_by?: string | null
          body?: NonNullable<Json>
          case_id?: string
          checked_at?: string | null
          checked_by?: string | null
          go_ahead_at?: string | null
          go_ahead_by?: string | null
          go_ahead_from?: string | null
          id?: string
          school_id?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "case_plans_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      case_proposals: {
        Row: {
          added_at: string
          added_by: string | null
          body: NonNullable<Json>
          case_id: string
          checked_at: string | null
          checked_by: string | null
          id: string
          kind: string
          removed_at: string | null
          removed_by: string | null
          school_id: string
          source_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          body: NonNullable<Json>
          case_id: string
          checked_at?: string | null
          checked_by?: string | null
          id?: string
          kind: string
          removed_at?: string | null
          removed_by?: string | null
          school_id: string
          source_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          body?: NonNullable<Json>
          case_id?: string
          checked_at?: string | null
          checked_by?: string | null
          id?: string
          kind?: string
          removed_at?: string | null
          removed_by?: string | null
          school_id?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_proposals_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_proposals_source_id_case_id_fkey"
            columns: ["source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_question_findings: {
        Row: {
          case_id: string
          finding_id: string
          question_id: string
          school_id: string
        }
        Insert: {
          case_id: string
          finding_id: string
          question_id: string
          school_id: string
        }
        Update: {
          case_id?: string
          finding_id?: string
          question_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_question_findings_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_question_findings_finding_id_case_id_fkey"
            columns: ["finding_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_findings"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_question_findings_question_id_case_id_fkey"
            columns: ["question_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_questions"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_questions: {
        Row: {
          added_at: string
          added_by: string | null
          answered_by_source_id: string | null
          approved_at: string | null
          approved_by: string | null
          body: string
          case_id: string
          id: string
          night_id: string | null
          person_id: string
          school_id: string
          sent_at: string | null
          unsure: string | null
          via: string
          why: string | null
          withdrawn_at: string | null
          withdrawn_by: string | null
          withdrawn_why: string | null
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          answered_by_source_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          body: string
          case_id: string
          id?: string
          night_id?: string | null
          person_id: string
          school_id: string
          sent_at?: string | null
          unsure?: string | null
          via: string
          why?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
          withdrawn_why?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          answered_by_source_id?: string | null
          approved_at?: string | null
          approved_by?: string | null
          body?: string
          case_id?: string
          id?: string
          night_id?: string | null
          person_id?: string
          school_id?: string
          sent_at?: string | null
          unsure?: string | null
          via?: string
          why?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
          withdrawn_why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_questions_answered_by_source_id_case_id_fkey"
            columns: ["answered_by_source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_questions_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_questions_night_id_case_id_fkey"
            columns: ["night_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_nights"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_questions_person_id_case_id_fkey"
            columns: ["person_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_people"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_readings: {
        Row: {
          added_at: string
          added_by: string | null
          case_id: string
          cut_short: boolean
          id: string
          input_tokens: number | null
          model: string | null
          outcome: string
          output_tokens: number | null
          reader: string
          school_id: string
          source_id: string
          title: string | null
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          case_id: string
          cut_short?: boolean
          id?: string
          input_tokens?: number | null
          model?: string | null
          outcome: string
          output_tokens?: number | null
          reader: string
          school_id: string
          source_id: string
          title?: string | null
        }
        Update: {
          added_at?: string
          added_by?: string | null
          case_id?: string
          cut_short?: boolean
          id?: string
          input_tokens?: number | null
          model?: string | null
          outcome?: string
          output_tokens?: number | null
          reader?: string
          school_id?: string
          source_id?: string
          title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "case_readings_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_readings_source_id_case_id_fkey"
            columns: ["source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_source_replies: {
        Row: {
          added_at: string
          case_id: string
          question_id: string
          school_id: string
          source_id: string
        }
        Insert: {
          added_at?: string
          case_id: string
          question_id: string
          school_id: string
          source_id: string
        }
        Update: {
          added_at?: string
          case_id?: string
          question_id?: string
          school_id?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_source_replies_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_source_replies_question_id_case_id_fkey"
            columns: ["question_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_questions"
            referencedColumns: ["id", "case_id"]
          },
          {
            foreignKeyName: "case_source_replies_source_id_case_id_fkey"
            columns: ["source_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_sources"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      case_sources: {
        Row: {
          added_at: string
          added_by: string | null
          body: string | null
          case_id: string
          id: string
          kind: string
          person_id: string | null
          received_at: string
          removed_at: string | null
          removed_by: string | null
          removed_why: string | null
          school_id: string
          title: string | null
          via: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          body?: string | null
          case_id: string
          id?: string
          kind: string
          person_id?: string | null
          received_at?: string
          removed_at?: string | null
          removed_by?: string | null
          removed_why?: string | null
          school_id: string
          title?: string | null
          via: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          body?: string | null
          case_id?: string
          id?: string
          kind?: string
          person_id?: string | null
          received_at?: string
          removed_at?: string | null
          removed_by?: string | null
          removed_why?: string | null
          school_id?: string
          title?: string | null
          via?: string
        }
        Relationships: [
          {
            foreignKeyName: "case_sources_case_id_school_id_fkey"
            columns: ["case_id", "school_id"]
            isOneToOne: false
            referencedRelation: "onboarding_cases"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "case_sources_person_id_case_id_fkey"
            columns: ["person_id", "case_id"]
            isOneToOne: false
            referencedRelation: "case_people"
            referencedColumns: ["id", "case_id"]
          },
        ]
      }
      certificate_requests: {
        Row: {
          asked_at: string
          asked_by_guardian_id: string | null
          asked_by_name: string
          asked_by_user_id: string | null
          certificate: string
          closed_at: string | null
          closed_by_staff_id: string | null
          document_id: string | null
          id: string
          issued_document_id: string | null
          made_at: string | null
          made_by_staff_id: string | null
          outcome: string | null
          purpose: string
          replaced_document_ids: string[]
          reply: string | null
          request_key: string
          school_id: string
          student_id: string
          taken_back_at: string | null
          taken_back_by_guardian_id: string | null
        }
        Insert: {
          asked_at?: string
          asked_by_guardian_id?: string | null
          asked_by_name: string
          asked_by_user_id?: string | null
          certificate: string
          closed_at?: string | null
          closed_by_staff_id?: string | null
          document_id?: string | null
          id?: string
          issued_document_id?: string | null
          made_at?: string | null
          made_by_staff_id?: string | null
          outcome?: string | null
          purpose: string
          replaced_document_ids?: string[]
          reply?: string | null
          request_key: string
          school_id: string
          student_id: string
          taken_back_at?: string | null
          taken_back_by_guardian_id?: string | null
        }
        Update: {
          asked_at?: string
          asked_by_guardian_id?: string | null
          asked_by_name?: string
          asked_by_user_id?: string | null
          certificate?: string
          closed_at?: string | null
          closed_by_staff_id?: string | null
          document_id?: string | null
          id?: string
          issued_document_id?: string | null
          made_at?: string | null
          made_by_staff_id?: string | null
          outcome?: string | null
          purpose?: string
          replaced_document_ids?: string[]
          reply?: string | null
          request_key?: string
          school_id?: string
          student_id?: string
          taken_back_at?: string | null
          taken_back_by_guardian_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "certificate_requests_asked_by_fkey"
            columns: ["asked_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "certificate_requests_closed_by_fkey"
            columns: ["closed_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "certificate_requests_document_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "certificate_requests_issued_fkey"
            columns: ["issued_document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "certificate_requests_made_by_fkey"
            columns: ["made_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "certificate_requests_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "certificate_requests_student_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "certificate_requests_taken_back_by_fkey"
            columns: ["taken_back_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      child_note_line_wrongs: {
        Row: {
          line_id: string
          school_id: string
          staff_id: string | null
          staff_name: string | null
          wrong_at: string
        }
        Insert: {
          line_id: string
          school_id: string
          staff_id?: string | null
          staff_name?: string | null
          wrong_at?: string
        }
        Update: {
          line_id?: string
          school_id?: string
          staff_id?: string | null
          staff_name?: string | null
          wrong_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_note_line_wrongs_line_id_fkey"
            columns: ["line_id"]
            isOneToOne: true
            referencedRelation: "child_note_lines"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_note_line_wrongs_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      child_note_lines: {
        Row: {
          body: string
          id: string
          made_at: string
          model: string
          note_id: string
          school_id: string
          student_id: string
        }
        Insert: {
          body: string
          id?: string
          made_at?: string
          model: string
          note_id: string
          school_id: string
          student_id: string
        }
        Update: {
          body?: string
          id?: string
          made_at?: string
          model?: string
          note_id?: string
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_note_lines_note_id_school_id_fkey"
            columns: ["note_id", "school_id"]
            isOneToOne: false
            referencedRelation: "record_notes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "child_note_lines_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_note_lines_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      child_note_reads: {
        Row: {
          lines: number
          note_id: string
          read_at: string
          school_id: string
        }
        Insert: {
          lines: number
          note_id: string
          read_at?: string
          school_id: string
        }
        Update: {
          lines?: number
          note_id?: string
          read_at?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_note_reads_note_id_school_id_fkey"
            columns: ["note_id", "school_id"]
            isOneToOne: false
            referencedRelation: "record_notes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "child_note_reads_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      child_pattern_checks: {
        Row: {
          checked_on: string
          school_id: string
          student_id: string
        }
        Insert: {
          checked_on: string
          school_id: string
          student_id: string
        }
        Update: {
          checked_on?: string
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_pattern_checks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_pattern_checks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      child_pattern_hides: {
        Row: {
          hidden_at: string
          pattern_id: string
          user_id: string
        }
        Insert: {
          hidden_at?: string
          pattern_id: string
          user_id?: string
        }
        Update: {
          hidden_at?: string
          pattern_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_pattern_hides_pattern_id_fkey"
            columns: ["pattern_id"]
            isOneToOne: false
            referencedRelation: "child_patterns"
            referencedColumns: ["id"]
          },
        ]
      }
      child_patterns: {
        Row: {
          attendance_ids: string[]
          checked_at: string
          ended_at: string | null
          facts: Json
          found_on: string
          id: string
          key: string
          kind: string
          mark_ids: string[]
          school_id: string
          student_id: string
          subject_id: string | null
        }
        Insert: {
          attendance_ids?: string[]
          checked_at?: string
          ended_at?: string | null
          facts: Json
          found_on?: string
          id?: string
          key: string
          kind: string
          mark_ids?: string[]
          school_id: string
          student_id: string
          subject_id?: string | null
        }
        Update: {
          attendance_ids?: string[]
          checked_at?: string
          ended_at?: string | null
          facts?: Json
          found_on?: string
          id?: string
          key?: string
          kind?: string
          mark_ids?: string[]
          school_id?: string
          student_id?: string
          subject_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "child_patterns_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_patterns_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      child_leaving_notices: {
        Row: {
          id: string
          last_day: string
          new_school: string | null
          reason: string
          request_key: string
          school_id: string
          settled_at: string | null
          settled_by_staff_id: string | null
          settled_last_day: string | null
          student_id: string
          taken_back_at: string | null
          taken_back_by_guardian_id: string | null
          told_at: string
          told_by_guardian_id: string | null
          told_by_name: string
        }
        Insert: {
          id?: string
          last_day: string
          new_school?: string | null
          reason: string
          request_key: string
          school_id: string
          settled_at?: string | null
          settled_by_staff_id?: string | null
          settled_last_day?: string | null
          student_id: string
          taken_back_at?: string | null
          taken_back_by_guardian_id?: string | null
          told_at?: string
          told_by_guardian_id?: string | null
          told_by_name: string
        }
        Update: {
          id?: string
          last_day?: string
          new_school?: string | null
          reason?: string
          request_key?: string
          school_id?: string
          settled_at?: string | null
          settled_by_staff_id?: string | null
          settled_last_day?: string | null
          student_id?: string
          taken_back_at?: string | null
          taken_back_by_guardian_id?: string | null
          told_at?: string
          told_by_guardian_id?: string | null
          told_by_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "child_leaving_notices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "child_leaving_notices_settled_by_staff_id_school_id_fkey"
            columns: ["settled_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "child_leaving_notices_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "child_leaving_notices_taken_back_by_guardian_id_school_id_fkey"
            columns: ["taken_back_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "child_leaving_notices_told_by_guardian_id_school_id_fkey"
            columns: ["told_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      class_book_lists: {
        Row: {
          class_level_id: string
          content_type: string
          id: string
          list_id: string
          n: number
          school_id: string
          size_bytes: number
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          class_level_id: string
          content_type: string
          id?: string
          list_id: string
          n: number
          school_id: string
          size_bytes: number
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          class_level_id?: string
          content_type?: string
          id?: string
          list_id?: string
          n?: number
          school_id?: string
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "class_book_lists_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "class_book_lists_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      class_levels: {
        Row: {
          created_at: string
          id: string
          name: string
          school_id: string
          short_name: string
          sort_order: number
          standard_level: number | null
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          school_id: string
          short_name: string
          sort_order: number
          standard_level?: number | null
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          school_id?: string
          short_name?: string
          sort_order?: number
          standard_level?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_levels_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      class_subjects: {
        Row: {
          choice_block: string | null
          class_level_id: string
          created_at: string
          id: string
          school_id: string
          session_id: string
          subject_id: string
          taught_to: string
          updated_at: string
        }
        Insert: {
          choice_block?: string | null
          class_level_id: string
          created_at?: string
          id?: string
          school_id: string
          session_id: string
          subject_id: string
          taught_to?: string
          updated_at?: string
        }
        Update: {
          choice_block?: string | null
          class_level_id?: string
          created_at?: string
          id?: string
          school_id?: string
          session_id?: string
          subject_id?: string
          taught_to?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_subjects_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "class_subjects_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_subjects_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "class_subjects_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      cleared_items: {
        Row: {
          cleared_at: string
          item_key: string
          school_id: string
          user_id: string
        }
        Insert: {
          cleared_at?: string
          item_key: string
          school_id: string
          user_id?: string
        }
        Update: {
          cleared_at?: string
          item_key?: string
          school_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cleared_items_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      clock_runs: {
        Row: {
          finished_at: string | null
          id: string
          outcome: string | null
          started_at: string
          summary: Json
        }
        Insert: {
          finished_at?: string | null
          id?: string
          outcome?: string | null
          started_at?: string
          summary?: Json
        }
        Update: {
          finished_at?: string | null
          id?: string
          outcome?: string | null
          started_at?: string
          summary?: Json
        }
        Relationships: []
      }
      club_choice_answers: {
        Row: {
          chosen_at: string
          chosen_by: string | null
          chosen_by_name: string
          chosen_by_relation: string | null
          clubs: string[]
          id: string
          round_id: string
          school_id: string
          student_id: string
          turn_since: string
        }
        Insert: {
          chosen_at?: string
          chosen_by?: string | null
          chosen_by_name: string
          chosen_by_relation?: string | null
          clubs: string[]
          id?: string
          round_id: string
          school_id: string
          student_id: string
          turn_since: string
        }
        Update: {
          chosen_at?: string
          chosen_by?: string | null
          chosen_by_name?: string
          chosen_by_relation?: string | null
          clubs?: string[]
          id?: string
          round_id?: string
          school_id?: string
          student_id?: string
          turn_since?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_choice_answers_round_id_school_id_fkey"
            columns: ["round_id", "school_id"]
            isOneToOne: false
            referencedRelation: "club_choice_rounds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_answers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_choice_answers_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      club_choice_places: {
        Row: {
          choice: number | null
          group_id: string | null
          round_id: string
          school_id: string
          student_id: string
          turn: number | null
        }
        Insert: {
          choice?: number | null
          group_id?: string | null
          round_id: string
          school_id: string
          student_id: string
          turn?: number | null
        }
        Update: {
          choice?: number | null
          group_id?: string | null
          round_id?: string
          school_id?: string
          student_id?: string
          turn?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "club_choice_places_group_id_school_id_fkey"
            columns: ["group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_places_round_id_school_id_fkey"
            columns: ["round_id", "school_id"]
            isOneToOne: false
            referencedRelation: "club_choice_rounds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_places_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_choice_places_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      club_choice_round_clubs: {
        Row: {
          group_id: string
          round_id: string
          school_id: string
        }
        Insert: {
          group_id: string
          round_id: string
          school_id: string
        }
        Update: {
          group_id?: string
          round_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "club_choice_round_clubs_group_id_school_id_fkey"
            columns: ["group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_round_clubs_round_id_school_id_fkey"
            columns: ["round_id", "school_id"]
            isOneToOne: false
            referencedRelation: "club_choice_rounds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_round_clubs_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      club_choice_rounds: {
        Row: {
          asked_at: string
          asked_by: string | null
          drawn_at: string | null
          drawn_by: string | null
          id: string
          last_day: string
          placed_at: string | null
          placed_by: string | null
          places_by: string
          school_id: string
          seed: string | null
          stopped_at: string | null
          stopped_by: string | null
          take_turns: boolean
        }
        Insert: {
          asked_at?: string
          asked_by?: string | null
          drawn_at?: string | null
          drawn_by?: string | null
          id?: string
          last_day: string
          placed_at?: string | null
          placed_by?: string | null
          places_by?: string
          school_id: string
          seed?: string | null
          stopped_at?: string | null
          stopped_by?: string | null
          take_turns?: boolean
        }
        Update: {
          asked_at?: string
          asked_by?: string | null
          drawn_at?: string | null
          drawn_by?: string | null
          id?: string
          last_day?: string
          placed_at?: string | null
          placed_by?: string | null
          places_by?: string
          school_id?: string
          seed?: string | null
          stopped_at?: string | null
          stopped_by?: string | null
          take_turns?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "club_choice_rounds_asked_by_school_id_fkey"
            columns: ["asked_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_rounds_drawn_by_school_id_fkey"
            columns: ["drawn_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_rounds_placed_by_school_id_fkey"
            columns: ["placed_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "club_choice_rounds_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "club_choice_rounds_stopped_by_school_id_fkey"
            columns: ["stopped_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      consents: {
        Row: {
          captured_by: string | null
          consented_at: string
          created_at: string
          evidence_document_id: string | null
          id: string
          lawful_basis: string
          method: string | null
          purpose: string
          school_id: string
          student_id: string
          updated_at: string
          withdrawal_reason: string | null
          withdrawn_at: string | null
        }
        Insert: {
          captured_by?: string | null
          consented_at?: string
          created_at?: string
          evidence_document_id?: string | null
          id?: string
          lawful_basis?: string
          method?: string | null
          purpose: string
          school_id: string
          student_id: string
          updated_at?: string
          withdrawal_reason?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          captured_by?: string | null
          consented_at?: string
          created_at?: string
          evidence_document_id?: string | null
          id?: string
          lawful_basis?: string
          method?: string | null
          purpose?: string
          school_id?: string
          student_id?: string
          updated_at?: string
          withdrawal_reason?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "consents_captured_by_fkey"
            columns: ["captured_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_evidence_document_id_fkey"
            columns: ["evidence_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "consents_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      // No grant to anyone: read and written only inside the documents
      // functions (migration 20261112200000).
      department_jobs: {
        Row: {
          built_in_key: string | null
          created_at: string
          department_id: string
          id: string
          name: string
          retired_at: string | null
          school_id: string
          updated_at: string
        }
        Insert: {
          built_in_key?: string | null
          created_at?: string
          department_id: string
          id?: string
          name: string
          retired_at?: string | null
          school_id: string
          updated_at?: string
        }
        Update: {
          built_in_key?: string | null
          created_at?: string
          department_id?: string
          id?: string
          name?: string
          retired_at?: string | null
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_jobs_department_id_school_id_fkey"
            columns: ["department_id", "school_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "department_jobs_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      department_member_jobs: {
        Row: {
          created_at: string
          job_id: string
          member_id: string
          school_id: string
        }
        Insert: {
          created_at?: string
          job_id: string
          member_id: string
          school_id: string
        }
        Update: {
          created_at?: string
          job_id?: string
          member_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "department_member_jobs_job_id_school_id_fkey"
            columns: ["job_id", "school_id"]
            isOneToOne: false
            referencedRelation: "department_jobs"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "department_member_jobs_member_id_school_id_fkey"
            columns: ["member_id", "school_id"]
            isOneToOne: false
            referencedRelation: "department_members"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "department_member_jobs_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      department_members: {
        Row: {
          carries_access: boolean
          created_at: string
          department_id: string
          head_from: string | null
          head_to: string | null
          id: string
          is_head: boolean
          school_id: string
          staff_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          carries_access?: boolean
          created_at?: string
          department_id: string
          head_from?: string | null
          head_to?: string | null
          id?: string
          is_head?: boolean
          school_id: string
          staff_id: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Update: {
          carries_access?: boolean
          created_at?: string
          department_id?: string
          head_from?: string | null
          head_to?: string | null
          id?: string
          is_head?: boolean
          school_id?: string
          staff_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "department_members_department_id_school_id_fkey"
            columns: ["department_id", "school_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "department_members_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "department_members_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      departments: {
        Row: {
          built_in_key: string | null
          created_at: string
          id: string
          is_on: boolean
          name: string
          purpose: string | null
          school_id: string
          sort_order: number
          updated_at: string
          work_goes_to: string | null
        }
        Insert: {
          built_in_key?: string | null
          created_at?: string
          id?: string
          is_on?: boolean
          name: string
          purpose?: string | null
          school_id: string
          sort_order?: number
          updated_at?: string
          work_goes_to?: string | null
        }
        Update: {
          built_in_key?: string | null
          created_at?: string
          id?: string
          is_on?: boolean
          name?: string
          purpose?: string | null
          school_id?: string
          sort_order?: number
          updated_at?: string
          work_goes_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "departments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_work_goes_to_school_id_fkey"
            columns: ["work_goes_to", "school_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      deck_pictures: {
        Row: {
          added_at: string
          document_id: string
          file_id: string
          school_id: string
        }
        Insert: {
          added_at?: string
          document_id: string
          file_id: string
          school_id: string
        }
        Update: {
          added_at?: string
          document_id?: string
          file_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "deck_pictures_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "deck_pictures_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      direct_sending_switches: {
        Row: {
          id: number
          school_id: string
          turned_at: string
          turned_by: string | null
          turned_on: boolean
        }
        Insert: {
          id?: never
          school_id: string
          turned_at?: string
          turned_by?: string | null
          turned_on: boolean
        }
        Update: {
          id?: never
          school_id?: string
          turned_at?: string
          turned_by?: string | null
          turned_on?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "direct_sending_switches_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "direct_sending_switches_turned_by_fkey"
            columns: ["turned_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      document_comments: {
        Row: {
          anchor: NonNullable<Json>
          author_id: string | null
          body: string
          created_at: string
          document_id: string
          id: string
          parent_id: string | null
          resolved_at: string | null
          resolved_by: string | null
          school_id: string
        }
        Insert: {
          anchor?: NonNullable<Json>
          author_id?: string | null
          body: string
          created_at?: string
          document_id: string
          id?: string
          parent_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          school_id: string
        }
        Update: {
          anchor?: NonNullable<Json>
          author_id?: string | null
          body?: string
          created_at?: string
          document_id?: string
          id?: string
          parent_id?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_comments_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_comments_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "document_comments"
            referencedColumns: ["id"]
          },
        ]
      }
      document_issue_requests: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          document_id: string
          id: string
          issued_document_id: string | null
          kind: string
          note: string | null
          outcome: string | null
          reply: string | null
          school_id: string
          sent_at: string
          sent_by: string | null
          student_id: string | null
          title: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          document_id: string
          id?: string
          issued_document_id?: string | null
          kind: string
          note?: string | null
          outcome?: string | null
          reply?: string | null
          school_id: string
          sent_at?: string
          sent_by?: string | null
          student_id?: string | null
          title: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          document_id?: string
          id?: string
          issued_document_id?: string | null
          kind?: string
          note?: string | null
          outcome?: string | null
          reply?: string | null
          school_id?: string
          sent_at?: string
          sent_by?: string | null
          student_id?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_issue_requests_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_issue_requests_issued_document_id_school_id_fkey"
            columns: ["issued_document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_issue_requests_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_issue_requests_student_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      document_layouts: {
        Row: {
          activated_at: string | null
          activated_by: string | null
          body: NonNullable<Json>
          example_file_id: string | null
          id: string
          kind: string
          made_at: string
          made_by: string | null
          name: string
          replaces_id: string | null
          retired_at: string | null
          school_id: string
          source: string
          status: string
          unplaced: NonNullable<Json>
        }
        Insert: {
          activated_at?: string | null
          activated_by?: string | null
          body: NonNullable<Json>
          example_file_id?: string | null
          id?: string
          kind: string
          made_at?: string
          made_by?: string | null
          name: string
          replaces_id?: string | null
          retired_at?: string | null
          school_id: string
          source: string
          status?: string
          unplaced?: NonNullable<Json>
        }
        Update: {
          activated_at?: string | null
          activated_by?: string | null
          body?: NonNullable<Json>
          example_file_id?: string | null
          id?: string
          kind?: string
          made_at?: string
          made_by?: string | null
          name?: string
          replaces_id?: string | null
          retired_at?: string | null
          school_id?: string
          source?: string
          status?: string
          unplaced?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "document_layouts_example_file_id_school_id_fkey"
            columns: ["example_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_layouts_replaces_id_fkey"
            columns: ["replaces_id"]
            isOneToOne: false
            referencedRelation: "document_layouts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_layouts_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      document_links: {
        Row: {
          confidence: number | null
          created_at: string
          document_id: string
          entity_id: string
          entity_type: string
          field: string | null
          id: string
          school_id: string
          source_region: Json | null
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          document_id: string
          entity_id: string
          entity_type: string
          field?: string | null
          id?: string
          school_id: string
          source_region?: Json | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          document_id?: string
          entity_id?: string
          entity_type?: string
          field?: string | null
          id?: string
          school_id?: string
          source_region?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "document_links_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_links_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      document_settings: {
        Row: {
          font: string
          grade_bands: NonNullable<Json>
          heading_colour: string | null
          letterhead: NonNullable<Json>
          logo_file_id: string | null
          number_prefix: string | null
          school_id: string
          slides_template_id: string | null
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          font?: string
          grade_bands?: NonNullable<Json>
          heading_colour?: string | null
          letterhead?: NonNullable<Json>
          logo_file_id?: string | null
          number_prefix?: string | null
          school_id: string
          slides_template_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          font?: string
          grade_bands?: NonNullable<Json>
          heading_colour?: string | null
          letterhead?: NonNullable<Json>
          logo_file_id?: string | null
          number_prefix?: string | null
          school_id?: string
          slides_template_id?: string | null
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_settings_logo_file_id_school_id_fkey"
            columns: ["logo_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_settings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: true
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_settings_slides_template_fkey"
            columns: ["slides_template_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      document_shares: {
        Row: {
          access: string
          document_id: string
          school_id: string
          shared_at: string
          shared_by: string | null
          user_id: string
        }
        Insert: {
          access: string
          document_id: string
          school_id: string
          shared_at?: string
          shared_by?: string | null
          user_id: string
        }
        Update: {
          access?: string
          document_id?: string
          school_id?: string
          shared_at?: string
          shared_by?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "document_shares_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      document_signatures: {
        Row: {
          agreed_words: string
          answer: string | null
          checked_by: string
          code_id: string | null
          copy_id: string | null
          copy_slot: number | null
          device: string | null
          file_id: string
          id: string
          image_file_id: string | null
          ip: string | null
          role_label: string
          school_id: string
          sha256: string
          signed_at: string
          signer_id: string | null
          typed_name: string
          user_id: string | null
        }
        Insert: {
          agreed_words: string
          answer?: string | null
          checked_by?: string
          code_id?: string | null
          copy_id?: string | null
          copy_slot?: number | null
          device?: string | null
          file_id: string
          id?: string
          image_file_id?: string | null
          ip?: string | null
          role_label: string
          school_id: string
          sha256: string
          signed_at?: string
          signer_id?: string | null
          typed_name: string
          user_id?: string | null
        }
        Update: {
          agreed_words?: string
          answer?: string | null
          checked_by?: string
          code_id?: string | null
          copy_id?: string | null
          copy_slot?: number | null
          device?: string | null
          file_id?: string
          id?: string
          image_file_id?: string | null
          ip?: string | null
          role_label?: string
          school_id?: string
          sha256?: string
          signed_at?: string
          signer_id?: string | null
          typed_name?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_signatures_code_id_fkey"
            columns: ["code_id"]
            isOneToOne: true
            referencedRelation: "signing_codes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_signatures_copy_id_school_id_fkey"
            columns: ["copy_id", "school_id"]
            isOneToOne: false
            referencedRelation: "signed_copies"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_signatures_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_signatures_image_file_id_school_id_fkey"
            columns: ["image_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_signatures_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_signatures_signer_id_school_id_fkey"
            columns: ["signer_id", "school_id"]
            isOneToOne: false
            referencedRelation: "document_signers"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      document_signers: {
        Row: {
          box_h: number | null
          box_page: number | null
          box_w: number | null
          box_x: number | null
          box_y: number | null
          id: string
          position: number
          role_label: string
          school_id: string
          signing_id: string
          user_id: string | null
        }
        Insert: {
          box_h?: number | null
          box_page?: number | null
          box_w?: number | null
          box_x?: number | null
          box_y?: number | null
          id?: string
          position: number
          role_label: string
          school_id: string
          signing_id: string
          user_id?: string | null
        }
        Update: {
          box_h?: number | null
          box_page?: number | null
          box_w?: number | null
          box_x?: number | null
          box_y?: number | null
          id?: string
          position?: number
          role_label?: string
          school_id?: string
          signing_id?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_signers_signing_id_school_id_fkey"
            columns: ["signing_id", "school_id"]
            isOneToOne: false
            referencedRelation: "document_signings"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      document_signings: {
        Row: {
          completed_at: string | null
          completes: string
          first_file_id: string | null
          id: string
          issue_id: string
          latest_file_id: string | null
          printed_at: string | null
          school_id: string
          sent_at: string
          sent_by: string | null
          show_family: boolean
          tapped_at: string | null
          tapped_by: string | null
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        Insert: {
          completed_at?: string | null
          completes: string
          first_file_id?: string | null
          id?: string
          issue_id: string
          latest_file_id?: string | null
          printed_at?: string | null
          school_id: string
          sent_at?: string
          sent_by?: string | null
          show_family?: boolean
          tapped_at?: string | null
          tapped_by?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          completed_at?: string | null
          completes?: string
          first_file_id?: string | null
          id?: string
          issue_id?: string
          latest_file_id?: string | null
          printed_at?: string | null
          school_id?: string
          sent_at?: string
          sent_by?: string | null
          show_family?: boolean
          tapped_at?: string | null
          tapped_by?: string | null
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_signings_first_file_id_school_id_fkey"
            columns: ["first_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_signings_issue_id_school_id_fkey"
            columns: ["issue_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_signings_latest_file_id_school_id_fkey"
            columns: ["latest_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "document_signings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      document_versions: {
        Row: {
          body: NonNullable<Json>
          document_id: string
          fingerprint: string
          id: string
          name: string | null
          saved_at: string
          saved_by: string | null
          school_id: string
          version_no: number
        }
        Insert: {
          body: NonNullable<Json>
          document_id: string
          fingerprint: string
          id?: string
          name?: string | null
          saved_at?: string
          saved_by?: string | null
          school_id: string
          version_no: number
        }
        Update: {
          body?: NonNullable<Json>
          document_id?: string
          fingerprint?: string
          id?: string
          name?: string | null
          saved_at?: string
          saved_by?: string | null
          school_id?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "document_versions_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      documents: {
        Row: {
          byte_size: number | null
          classification: string | null
          classifier_confidence: number | null
          commit_key: string | null
          content_hash: string
          doc_type: string | null
          extraction: Json | null
          extraction_status: string
          full_text: string | null
          id: string
          mime: string | null
          resolved_links: Json | null
          review_status: string | null
          school_id: string
          sensitivity_tier: string | null
          storage_path: string
          updated_at: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          byte_size?: number | null
          classification?: string | null
          classifier_confidence?: number | null
          commit_key?: string | null
          content_hash: string
          doc_type?: string | null
          extraction?: Json | null
          extraction_status?: string
          full_text?: string | null
          id?: string
          mime?: string | null
          resolved_links?: Json | null
          review_status?: string | null
          school_id: string
          sensitivity_tier?: string | null
          storage_path: string
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          byte_size?: number | null
          classification?: string | null
          classifier_confidence?: number | null
          commit_key?: string | null
          content_hash?: string
          doc_type?: string | null
          extraction?: Json | null
          extraction_status?: string
          full_text?: string | null
          id?: string
          mime?: string | null
          resolved_links?: Json | null
          review_status?: string | null
          school_id?: string
          sensitivity_tier?: string | null
          storage_path?: string
          updated_at?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "documents_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "documents_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      early_collection_people: {
        Row: {
          added_at: string
          added_by_guardian_id: string | null
          added_by_name: string
          added_by_relation: string | null
          added_by_side: string
          added_by_staff_id: string | null
          full_name: string
          id: string
          phone: string
          relation: string
          removed_at: string | null
          removed_by_guardian_id: string | null
          removed_by_name: string | null
          removed_by_staff_id: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          added_at?: string
          added_by_guardian_id?: string | null
          added_by_name: string
          added_by_relation?: string | null
          added_by_side: string
          added_by_staff_id?: string | null
          full_name: string
          id?: string
          phone: string
          relation: string
          removed_at?: string | null
          removed_by_guardian_id?: string | null
          removed_by_name?: string | null
          removed_by_staff_id?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          added_at?: string
          added_by_guardian_id?: string | null
          added_by_name?: string
          added_by_relation?: string | null
          added_by_side?: string
          added_by_staff_id?: string | null
          full_name?: string
          id?: string
          phone?: string
          relation?: string
          removed_at?: string | null
          removed_by_guardian_id?: string | null
          removed_by_name?: string | null
          removed_by_staff_id?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "early_collection_people_added_by_guardian_id_school_id_fkey"
            columns: ["added_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "early_collection_people_added_by_staff_id_fkey"
            columns: ["added_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collection_people_removed_by_guardian_id_school_id_fkey"
            columns: ["removed_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "early_collection_people_removed_by_staff_id_fkey"
            columns: ["removed_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collection_people_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collection_people_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      early_collections: {
        Row: {
          collected_at: string
          collected_on: string
          collector_guardian_id: string | null
          collector_name: string
          collector_person_id: string | null
          collector_relation: string | null
          id: string
          id_checked: string
          in_error_at: string | null
          in_error_by_name: string | null
          in_error_by_staff_id: string | null
          recorded_by_name: string
          recorded_by_staff_id: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          collected_at?: string
          collected_on: string
          collector_guardian_id?: string | null
          collector_name: string
          collector_person_id?: string | null
          collector_relation?: string | null
          id?: string
          id_checked: string
          in_error_at?: string | null
          in_error_by_name?: string | null
          in_error_by_staff_id?: string | null
          recorded_by_name: string
          recorded_by_staff_id?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          collected_at?: string
          collected_on?: string
          collector_guardian_id?: string | null
          collector_name?: string
          collector_person_id?: string | null
          collector_relation?: string | null
          id?: string
          id_checked?: string
          in_error_at?: string | null
          in_error_by_name?: string | null
          in_error_by_staff_id?: string | null
          recorded_by_name?: string
          recorded_by_staff_id?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "early_collections_collector_guardian_id_school_id_fkey"
            columns: ["collector_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "early_collections_collector_person_id_fkey"
            columns: ["collector_person_id"]
            isOneToOne: false
            referencedRelation: "early_collection_people"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collections_in_error_by_staff_id_fkey"
            columns: ["in_error_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collections_recorded_by_staff_id_fkey"
            columns: ["recorded_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collections_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "early_collections_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      enrollments: {
        Row: {
          admission_id: string
          created_at: string
          id: string
          roll_no: string | null
          school_id: string
          section_id: string
          session_id: string
          status: string
          student_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          admission_id: string
          created_at?: string
          id?: string
          roll_no?: string | null
          school_id: string
          section_id: string
          session_id: string
          status?: string
          student_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          admission_id?: string
          created_at?: string
          id?: string
          roll_no?: string | null
          school_id?: string
          section_id?: string
          session_id?: string
          status?: string
          student_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_admission_id_student_id_school_id_fkey"
            columns: ["admission_id", "student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_admissions"
            referencedColumns: ["id", "student_id", "school_id"]
          },
          {
            foreignKeyName: "enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_section_id_session_id_school_id_fkey"
            columns: ["section_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "session_id", "school_id"]
          },
          {
            foreignKeyName: "enrollments_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_criteria: {
        Row: {
          community: string | null
          id: string
          kind: string
          scheme_id: string
          school_id: string
          sort_order: number
        }
        Insert: {
          community?: string | null
          id?: string
          kind: string
          scheme_id: string
          school_id: string
          sort_order: number
        }
        Update: {
          community?: string | null
          id?: string
          kind?: string
          scheme_id?: string
          school_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "entry_criteria_kind_fkey"
            columns: ["kind"]
            isOneToOne: false
            referencedRelation: "entry_criterion_kinds"
            referencedColumns: ["code"]
          },
          {
            foreignKeyName: "entry_criteria_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_criterion_kinds: {
        Row: {
          answer: string
          choices: Json | null
          code: string
          hint: string
          label: string
          minority_only: boolean
          sort_order: number
        }
        Insert: {
          answer: string
          choices?: Json | null
          code: string
          hint: string
          label: string
          minority_only?: boolean
          sort_order: number
        }
        Update: {
          answer?: string
          choices?: Json | null
          code?: string
          hint?: string
          label?: string
          minority_only?: boolean
          sort_order?: number
        }
        Relationships: []
      }
      entry_criterion_options: {
        Row: {
          choice: string | null
          criterion_id: string
          id: string
          label: string
          points: number
          scheme_id: string
          school_id: string
          sort_order: number
        }
        Insert: {
          choice?: string | null
          criterion_id: string
          id?: string
          label: string
          points: number
          scheme_id: string
          school_id: string
          sort_order: number
        }
        Update: {
          choice?: string | null
          criterion_id?: string
          id?: string
          label?: string
          points?: number
          scheme_id?: string
          school_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "entry_criterion_options_criterion_id_scheme_id_fkey"
            columns: ["criterion_id", "scheme_id"]
            isOneToOne: false
            referencedRelation: "entry_criteria"
            referencedColumns: ["id", "scheme_id"]
          },
        ]
      }
      entry_draw_results: {
        Row: {
          draw_id: string
          held_at: string
          id: string
          present: string | null
          reason: string | null
          recorded_at: string
          recorded_by: string | null
          school_id: string
          seed: string | null
          video: string
        }
        Insert: {
          draw_id: string
          held_at: string
          id?: string
          present?: string | null
          reason?: string | null
          recorded_at?: string
          recorded_by?: string | null
          school_id: string
          seed?: string | null
          video: string
        }
        Update: {
          draw_id?: string
          held_at?: string
          id?: string
          present?: string | null
          reason?: string | null
          recorded_at?: string
          recorded_by?: string | null
          school_id?: string
          seed?: string | null
          video?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_draw_results_draw_id_school_id_fkey"
            columns: ["draw_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_draws"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_draw_results_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_draw_slips: {
        Row: {
          application_id: string
          position: number
          result_id: string
          school_id: string
        }
        Insert: {
          application_id: string
          position: number
          result_id: string
          school_id: string
        }
        Update: {
          application_id?: string
          position?: number
          result_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_draw_slips_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_draw_slips_result_id_school_id_fkey"
            columns: ["result_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_draw_results"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_draws: {
        Row: {
          class_level_id: string
          held_at: string
          id: string
          kind: string
          method: string
          notice_failed: number | null
          notice_sent: number | null
          noticed_at: string | null
          place: string
          points: number | null
          scheduled_at: string
          scheduled_by: string | null
          scheme_id: string
          school_id: string
          seat_group: string
        }
        Insert: {
          class_level_id: string
          held_at: string
          id?: string
          kind: string
          method?: string
          notice_failed?: number | null
          notice_sent?: number | null
          noticed_at?: string | null
          place: string
          points?: number | null
          scheduled_at?: string
          scheduled_by?: string | null
          scheme_id: string
          school_id: string
          seat_group: string
        }
        Update: {
          class_level_id?: string
          held_at?: string
          id?: string
          kind?: string
          method?: string
          notice_failed?: number | null
          notice_sent?: number | null
          noticed_at?: string | null
          place?: string
          points?: number | null
          scheduled_at?: string
          scheduled_by?: string | null
          scheme_id?: string
          school_id?: string
          seat_group?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_draws_scheduled_by_fkey"
            columns: ["scheduled_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_draws_scheme_id_class_level_id_fkey"
            columns: ["scheme_id", "class_level_id"]
            isOneToOne: false
            referencedRelation: "entry_scheme_classes"
            referencedColumns: ["scheme_id", "class_level_id"]
          },
          {
            foreignKeyName: "entry_draws_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_list_entries: {
        Row: {
          application_id: string
          applied_group: string
          breakdown: NonNullable<Json>
          list_id: string
          outcome: string
          place: number | null
          points: number
          school_id: string
          seat_group: string
          twin_set: string | null
        }
        Insert: {
          application_id: string
          applied_group: string
          breakdown: NonNullable<Json>
          list_id: string
          outcome: string
          place?: number | null
          points: number
          school_id: string
          seat_group: string
          twin_set?: string | null
        }
        Update: {
          application_id?: string
          applied_group?: string
          breakdown?: NonNullable<Json>
          list_id?: string
          outcome?: string
          place?: number | null
          points?: number
          school_id?: string
          seat_group?: string
          twin_set?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entry_list_entries_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_list_entries_list_id_school_id_fkey"
            columns: ["list_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_lists"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_lists: {
        Row: {
          built_at: string
          built_by: string | null
          class_level_id: string
          id: string
          notice_failed: number | null
          notice_sent: number | null
          notice_started_at: string | null
          noticed_at: string | null
          published_at: string | null
          published_by: string | null
          round: string
          scheme_id: string
          school_id: string
          status: string
        }
        Insert: {
          built_at?: string
          built_by?: string | null
          class_level_id: string
          id?: string
          notice_failed?: number | null
          notice_sent?: number | null
          notice_started_at?: string | null
          noticed_at?: string | null
          published_at?: string | null
          published_by?: string | null
          round?: string
          scheme_id: string
          school_id: string
          status?: string
        }
        Update: {
          built_at?: string
          built_by?: string | null
          class_level_id?: string
          id?: string
          notice_failed?: number | null
          notice_sent?: number | null
          notice_started_at?: string | null
          noticed_at?: string | null
          published_at?: string | null
          published_by?: string | null
          round?: string
          scheme_id?: string
          school_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_lists_built_by_fkey"
            columns: ["built_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_lists_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_lists_scheme_id_class_level_id_fkey"
            columns: ["scheme_id", "class_level_id"]
            isOneToOne: false
            referencedRelation: "entry_scheme_classes"
            referencedColumns: ["scheme_id", "class_level_id"]
          },
          {
            foreignKeyName: "entry_lists_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_localities: {
        Row: {
          id: string
          name: string
          option_id: string
          scheme_id: string
          school_id: string
        }
        Insert: {
          id?: string
          name: string
          option_id: string
          scheme_id: string
          school_id: string
        }
        Update: {
          id?: string
          name?: string
          option_id?: string
          scheme_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_localities_option_id_scheme_id_fkey"
            columns: ["option_id", "scheme_id"]
            isOneToOne: false
            referencedRelation: "entry_criterion_options"
            referencedColumns: ["id", "scheme_id"]
          },
        ]
      }
      entry_offer_ends: {
        Row: {
          application_id: string
          claim_kind: string | null
          ended_at: string
          ended_by: string | null
          id: string
          list_id: string
          note: string | null
          reason: string
          school_id: string
        }
        Insert: {
          application_id: string
          claim_kind?: string | null
          ended_at?: string
          ended_by?: string | null
          id?: string
          list_id: string
          note?: string | null
          reason: string
          school_id: string
        }
        Update: {
          application_id?: string
          claim_kind?: string | null
          ended_at?: string
          ended_by?: string | null
          id?: string
          list_id?: string
          note?: string | null
          reason?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_offer_ends_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_offer_ends_ended_by_fkey"
            columns: ["ended_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_offer_ends_list_id_school_id_fkey"
            columns: ["list_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_lists"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_scheme_classes: {
        Row: {
          class_level_id: string
          general_fill: string
          scheme_id: string
          school_id: string
          seats: number
        }
        Insert: {
          class_level_id: string
          general_fill?: string
          scheme_id: string
          school_id: string
          seats: number
        }
        Update: {
          class_level_id?: string
          general_fill?: string
          scheme_id?: string
          school_id?: string
          seats?: number
        }
        Relationships: [
          {
            foreignKeyName: "entry_scheme_classes_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_scheme_classes_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_scheme_steps: {
        Row: {
          ends_on: string | null
          scheme_id: string
          school_id: string
          starts_on: string
          step: string
        }
        Insert: {
          ends_on?: string | null
          scheme_id: string
          school_id: string
          starts_on: string
          step: string
        }
        Update: {
          ends_on?: string | null
          scheme_id?: string
          school_id?: string
          starts_on?: string
          step?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_scheme_steps_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_schemes: {
        Row: {
          created_at: string
          id: string
          published_at: string | null
          published_by: string | null
          school_id: string
          session_id: string
          status: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          published_at?: string | null
          published_by?: string | null
          school_id: string
          session_id: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          published_at?: string | null
          published_by?: string | null
          school_id?: string
          session_id?: string
          status?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "entry_schemes_published_by_fkey"
            columns: ["published_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_schemes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_schemes_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_schemes_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      entry_seat_groups: {
        Row: {
          class_level_id: string
          fill: string
          kind: string
          scheme_id: string
          school_id: string
          seats: number
        }
        Insert: {
          class_level_id: string
          fill: string
          kind: string
          scheme_id: string
          school_id: string
          seats: number
        }
        Update: {
          class_level_id?: string
          fill?: string
          kind?: string
          scheme_id?: string
          school_id?: string
          seats?: number
        }
        Relationships: [
          {
            foreignKeyName: "entry_seat_groups_scheme_id_class_level_id_fkey"
            columns: ["scheme_id", "class_level_id"]
            isOneToOne: false
            referencedRelation: "entry_scheme_classes"
            referencedColumns: ["scheme_id", "class_level_id"]
          },
          {
            foreignKeyName: "entry_seat_groups_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      entry_twins: {
        Row: {
          application_id: string
          class_level_id: string
          confirmed_at: string
          confirmed_by: string | null
          scheme_id: string
          school_id: string
          twin_set: string
        }
        Insert: {
          application_id: string
          class_level_id: string
          confirmed_at?: string
          confirmed_by?: string | null
          scheme_id: string
          school_id: string
          twin_set: string
        }
        Update: {
          application_id?: string
          class_level_id?: string
          confirmed_at?: string
          confirmed_by?: string | null
          scheme_id?: string
          school_id?: string
          twin_set?: string
        }
        Relationships: [
          {
            foreignKeyName: "entry_twins_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "entry_twins_confirmed_by_fkey"
            columns: ["confirmed_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "entry_twins_scheme_id_school_id_fkey"
            columns: ["scheme_id", "school_id"]
            isOneToOne: false
            referencedRelation: "entry_schemes"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          payload: NonNullable<Json>
          school_id: string
          source_document_id: string | null
        }
        Insert: {
          action: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type: string
          id?: never
          payload?: NonNullable<Json>
          school_id: string
          source_document_id?: string | null
        }
        Update: {
          action?: string
          actor_id?: string | null
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          id?: never
          payload?: NonNullable<Json>
          school_id?: string
          source_document_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "events_actor_id_fkey"
            columns: ["actor_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_source_document_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_child_choices: {
        Row: {
          choice: string
          created_at: string
          from_month: string
          head_id: string
          id: string
          school_id: string
          student_id: string
          to_month: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          choice: string
          created_at?: string
          from_month: string
          head_id: string
          id?: string
          school_id: string
          student_id: string
          to_month?: string | null
          updated_at?: string
        }
        Update: {
          choice?: string
          created_at?: string
          from_month?: string
          head_id?: string
          id?: string
          school_id?: string
          student_id?: string
          to_month?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_child_choices_head_id_school_id_fkey"
            columns: ["head_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_heads"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_child_choices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_child_choices_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fee_child_concessions: {
        Row: {
          concession_id: string
          created_at: string
          from_month: string
          id: string
          school_id: string
          student_id: string
          to_month: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          created_at?: string
          from_month: string
          id?: string
          school_id: string
          student_id: string
          to_month?: string | null
          updated_at?: string
        }
        Update: {
          concession_id?: string
          created_at?: string
          from_month?: string
          id?: string
          school_id?: string
          student_id?: string
          to_month?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_child_concessions_concession_id_school_id_fkey"
            columns: ["concession_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_concessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_child_concessions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_child_concessions_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fee_concession_heads: {
        Row: {
          concession_id: string
          head_id: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          concession_id: string
          head_id: string
          school_id: string
        }
        Update: {
          concession_id?: string
          head_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_concession_heads_concession_id_school_id_fkey"
            columns: ["concession_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_concessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_concession_heads_head_id_school_id_fkey"
            columns: ["head_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_heads"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_concession_heads_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_concessions: {
        Row: {
          created_at: string
          id: string
          name: string
          percent: number
          plan_id: string
          school_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          percent: number
          plan_id: string
          school_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          percent?: number
          plan_id?: string
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_concessions_plan_id_school_id_fkey"
            columns: ["plan_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_plans"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_concessions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_heads: {
        Row: {
          charged_by: string
          counts_for_tax: boolean | null
          created_at: string
          due_day: number
          id: string
          months: number[]
          name: string
          plan_id: string
          school_id: string
          sort_order: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          charged_by: string
          counts_for_tax?: boolean | null
          created_at?: string
          due_day: number
          id?: string
          months: number[]
          name: string
          plan_id: string
          school_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          charged_by?: string
          counts_for_tax?: boolean | null
          created_at?: string
          due_day?: number
          id?: string
          months?: number[]
          name?: string
          plan_id?: string
          school_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_heads_plan_id_school_id_fkey"
            columns: ["plan_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_plans"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_heads_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_pay_claim_lines: {
        Row: {
          amount: number
          claim_id: string
          head: string
          head_id: string
          id: string
          month: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          claim_id: string
          head: string
          head_id: string
          id?: string
          month: string
          school_id: string
        }
        Update: {
          amount?: number
          claim_id?: string
          head?: string
          head_id?: string
          id?: string
          month?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_pay_claim_lines_claim_id_school_id_fkey"
            columns: ["claim_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_pay_claims"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_pay_claim_lines_head_id_school_id_fkey"
            columns: ["head_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_heads"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_pay_claim_lines_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_pay_claims: {
        Row: {
          amount: number
          claimed_at: string
          claimed_by: string | null
          id: string
          note: string
          paid_on: string
          payer: string | null
          payment_id: string | null
          reference: string
          school_id: string
          session_id: string
          status: string
          status_at: string | null
          status_by: string | null
          status_note: string | null
          student_id: string
          way: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          claimed_at?: string
          claimed_by?: string | null
          id?: string
          note: string
          paid_on: string
          payer?: string | null
          payment_id?: string | null
          reference: string
          school_id: string
          session_id: string
          status?: string
          status_at?: string | null
          status_by?: string | null
          status_note?: string | null
          student_id: string
          way: string
        }
        Update: {
          amount?: number
          claimed_at?: string
          claimed_by?: string | null
          id?: string
          note?: string
          paid_on?: string
          payer?: string | null
          payment_id?: string | null
          reference?: string
          school_id?: string
          session_id?: string
          status?: string
          status_at?: string | null
          status_by?: string | null
          status_note?: string | null
          student_id?: string
          way?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_pay_claims_payment_id_school_id_fkey"
            columns: ["payment_id", "school_id"]
            isOneToOne: true
            referencedRelation: "fee_payments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_pay_claims_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_pay_claims_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_pay_claims_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fee_pay_ways_changes: {
        Row: {
          after: Json
          before: Json | null
          changed_at: string
          changed_by: string | null
          changed_by_staff: string | null
          id: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          after: Json
          before?: Json | null
          changed_at?: string
          changed_by?: string | null
          changed_by_staff?: string | null
          id?: string
          school_id: string
        }
        Update: {
          after?: Json
          before?: Json | null
          changed_at?: string
          changed_by?: string | null
          changed_by_staff?: string | null
          id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_pay_ways_changes_changed_by_staff_fkey"
            columns: ["changed_by_staff"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_pay_ways_changes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_payment_lines: {
        Row: {
          amount: number
          head: string
          head_id: string
          id: string
          month: string
          payment_id: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          head: string
          head_id: string
          id?: string
          month: string
          payment_id: string
          school_id: string
        }
        Update: {
          amount?: number
          head?: string
          head_id?: string
          id?: string
          month?: string
          payment_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_payment_lines_head_id_school_id_fkey"
            columns: ["head_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_heads"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_payment_lines_payment_id_school_id_fkey"
            columns: ["payment_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_payments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_payment_lines_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_payments: {
        Row: {
          amount: number
          cancellation_id: string | null
          id: string
          payer: string | null
          receipt_id: string
          received_on: string
          recorded_at: string
          recorded_by: string | null
          reference: string | null
          school_id: string
          session_id: string
          status: string
          status_at: string | null
          status_by: string | null
          status_note: string | null
          status_on: string | null
          student_id: string
          way: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          cancellation_id?: string | null
          id?: string
          payer?: string | null
          receipt_id: string
          received_on: string
          recorded_at?: string
          recorded_by?: string | null
          reference?: string | null
          school_id: string
          session_id: string
          status?: string
          status_at?: string | null
          status_by?: string | null
          status_note?: string | null
          status_on?: string | null
          student_id: string
          way: string
        }
        Update: {
          amount?: number
          cancellation_id?: string | null
          id?: string
          payer?: string | null
          receipt_id?: string
          received_on?: string
          recorded_at?: string
          recorded_by?: string | null
          reference?: string | null
          school_id?: string
          session_id?: string
          status?: string
          status_at?: string | null
          status_by?: string | null
          status_note?: string | null
          status_on?: string | null
          student_id?: string
          way?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_payments_cancellation_id_school_id_fkey"
            columns: ["cancellation_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_payments_receipt_id_school_id_fkey"
            columns: ["receipt_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_payments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_payments_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_payments_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fee_plans: {
        Row: {
          concessions_combine: string
          created_at: string
          id: string
          school_id: string
          session_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          concessions_combine: string
          created_at?: string
          id?: string
          school_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          concessions_combine?: string
          created_at?: string
          id?: string
          school_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_plans_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fee_plans_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fee_rates: {
        Row: {
          amount: number
          choice: string | null
          class_level_id: string | null
          created_at: string
          head_id: string
          id: string
          school_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          choice?: string | null
          class_level_id?: string | null
          created_at?: string
          head_id: string
          id?: string
          school_id: string
          updated_at?: string
        }
        Update: {
          amount?: number
          choice?: string | null
          class_level_id?: string | null
          created_at?: string
          head_id?: string
          id?: string
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_rates_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_rates_head_id_school_id_fkey"
            columns: ["head_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_heads"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_rates_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      family_confirm_asks: {
        Row: {
          asked_at: string
          asked_by: string | null
          asked_by_name: string
          document_id: string | null
          form: string | null
          id: string
          reason: string | null
          request_id: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          asked_at?: string
          asked_by?: string | null
          asked_by_name: string
          document_id?: string | null
          form?: string | null
          id?: string
          reason?: string | null
          request_id?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          asked_at?: string
          asked_by?: string | null
          asked_by_name?: string
          document_id?: string | null
          form?: string | null
          id?: string
          reason?: string | null
          request_id?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_confirm_asks_document_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_confirm_asks_request_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "certificate_requests"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_confirm_asks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_confirm_asks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      family_confirmations: {
        Row: {
          asks_seen_until: string | null
          asks_set_aside: string[]
          confirmed_at: string
          confirmed_by_guardian_id: string | null
          confirmed_by_name: string
          confirmed_by_relation: string | null
          confirmed_by_user: string | null
          id: string
          school_id: string
          student_id: string
        }
        Insert: {
          asks_seen_until?: string | null
          asks_set_aside?: string[]
          confirmed_at?: string
          confirmed_by_guardian_id?: string | null
          confirmed_by_name: string
          confirmed_by_relation?: string | null
          confirmed_by_user?: string | null
          id?: string
          school_id: string
          student_id: string
        }
        Update: {
          asks_seen_until?: string | null
          asks_set_aside?: string[]
          confirmed_at?: string
          confirmed_by_guardian_id?: string | null
          confirmed_by_name?: string
          confirmed_by_relation?: string | null
          confirmed_by_user?: string | null
          id?: string
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_confirmations_confirmed_by_guardian_id_school_id_fkey"
            columns: ["confirmed_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_confirmations_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_confirmations_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      family_consent_answers: {
        Row: {
          agreed: boolean
          answered_at: string
          guardian_id: string | null
          id: string
          language: string
          parent_name: string
          relation: string | null
          revision: number
          said_adult: boolean
          school_id: string
          shown: Json
          sign_in_of: string | null
          student_id: string
          user_id: string | null
          version: number
        }
        Insert: {
          agreed: boolean
          answered_at?: string
          guardian_id?: string | null
          id?: string
          language: string
          parent_name: string
          relation?: string | null
          revision: number
          said_adult: boolean
          school_id: string
          shown: Json
          sign_in_of?: string | null
          student_id: string
          user_id?: string | null
          version: number
        }
        Update: {
          agreed?: boolean
          answered_at?: string
          guardian_id?: string | null
          id?: string
          language?: string
          parent_name?: string
          relation?: string | null
          revision?: number
          said_adult?: boolean
          school_id?: string
          shown?: Json
          sign_in_of?: string | null
          student_id?: string
          user_id?: string | null
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "family_consent_answers_guardian_id_school_id_fkey"
            columns: ["guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_answers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_consent_answers_sign_in_of_school_id_fkey"
            columns: ["sign_in_of", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_answers_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_answers_version_language_revision_fkey"
            columns: ["version", "language", "revision"]
            isOneToOne: false
            referencedRelation: "family_consent_words"
            referencedColumns: ["version", "language", "revision"]
          },
        ]
      }
      family_consent_contacts: {
        Row: {
          email: string | null
          phone: string | null
          school_id: string
          set_at: string
          set_by_staff_id: string | null
          staff_id: string
        }
        Insert: {
          email?: string | null
          phone?: string | null
          school_id: string
          set_at?: string
          set_by_staff_id?: string | null
          staff_id: string
        }
        Update: {
          email?: string | null
          phone?: string | null
          school_id?: string
          set_at?: string
          set_by_staff_id?: string | null
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_consent_contacts_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: true
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_consent_contacts_set_by_staff_id_school_id_fkey"
            columns: ["set_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_contacts_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      family_consent_papers: {
        Row: {
          agreed: boolean
          file_id: string
          guardian_id: string | null
          id: string
          language: string
          mistake_marked_at: string | null
          mistake_marked_by: string | null
          parent_name: string
          recorded_at: string
          recorded_by: string | null
          relation: string | null
          revision: number
          said_adult: boolean
          school_id: string
          signed_on: string
          student_id: string
          version: number
        }
        Insert: {
          agreed: boolean
          file_id: string
          guardian_id?: string | null
          id?: string
          language: string
          mistake_marked_at?: string | null
          mistake_marked_by?: string | null
          parent_name: string
          recorded_at?: string
          recorded_by?: string | null
          relation?: string | null
          revision: number
          said_adult: boolean
          school_id: string
          signed_on: string
          student_id: string
          version: number
        }
        Update: {
          agreed?: boolean
          file_id?: string
          guardian_id?: string | null
          id?: string
          language?: string
          mistake_marked_at?: string | null
          mistake_marked_by?: string | null
          parent_name?: string
          recorded_at?: string
          recorded_by?: string | null
          relation?: string | null
          revision?: number
          said_adult?: boolean
          school_id?: string
          signed_on?: string
          student_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "family_consent_papers_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_papers_guardian_id_school_id_fkey"
            columns: ["guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_papers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_consent_papers_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_consent_papers_version_language_revision_fkey"
            columns: ["version", "language", "revision"]
            isOneToOne: false
            referencedRelation: "family_consent_words"
            referencedColumns: ["version", "language", "revision"]
          },
        ]
      }
      family_consent_words: {
        Row: {
          created_at: string
          language: string
          revision: number
          starts_on: string
          version: number
          words: Json
        }
        Insert: {
          created_at?: string
          language: string
          revision: number
          starts_on: string
          version: number
          words: Json
        }
        Update: {
          created_at?: string
          language?: string
          revision?: number
          starts_on?: string
          version?: number
          words?: Json
        }
        Relationships: []
      }
      family_detail_checks: {
        Row: {
          asked_at: string
          asked_by: string | null
          asked_by_name: string
          field: string
          id: string
          note: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          asked_at?: string
          asked_by?: string | null
          asked_by_name: string
          field: string
          id?: string
          note?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          asked_at?: string
          asked_by?: string | null
          asked_by_name?: string
          field?: string
          id?: string
          note?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_detail_checks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_detail_checks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fee_tax_certificate_lines: {
        Row: {
          amount: number
          head: string
          head_id: string
          id: string
          issue_id: string
          payment_id: string
          receipt_id: string
          school_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          head: string
          head_id: string
          id?: string
          issue_id: string
          payment_id: string
          receipt_id: string
          school_id: string
        }
        Update: {
          amount?: number
          head?: string
          head_id?: string
          id?: string
          issue_id?: string
          payment_id?: string
          receipt_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fee_tax_certificate_lines_head_id_school_id_fkey"
            columns: ["head_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_heads"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_tax_certificate_lines_issue_id_school_id_fkey"
            columns: ["issue_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_tax_certificates"
            referencedColumns: ["issue_id", "school_id"]
          },
          {
            foreignKeyName: "fee_tax_certificate_lines_payment_id_school_id_fkey"
            columns: ["payment_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fee_payments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_tax_certificate_lines_receipt_id_school_id_fkey"
            columns: ["receipt_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_tax_certificate_lines_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fee_tax_certificates: {
        Row: {
          issue_id: string
          left_out: string[]
          made_at: string
          name: string
          paid_to: string
          school_id: string
          tax_year: number
          total: number
        }
        ComputedFields: never
        Insert: {
          issue_id: string
          left_out?: string[]
          made_at?: string
          name: string
          paid_to: string
          school_id: string
          tax_year: number
          total: number
        }
        Update: {
          issue_id?: string
          left_out?: string[]
          made_at?: string
          name?: string
          paid_to?: string
          school_id?: string
          tax_year?: number
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "fee_tax_certificates_issue_id_school_id_fkey"
            columns: ["issue_id", "school_id"]
            isOneToOne: true
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fee_tax_certificates_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_group_pieces: {
        Row: {
          by_hand: boolean
          group_id: string
          piece_id: string
          placed_at: string
          placed_by: string | null
          review_id: string | null
        }
        Insert: {
          by_hand?: boolean
          group_id: string
          piece_id: string
          placed_at?: string
          placed_by?: string | null
          review_id?: string | null
        }
        Update: {
          by_hand?: boolean
          group_id?: string
          piece_id?: string
          placed_at?: string
          placed_by?: string | null
          review_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_group_pieces_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "feedback_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_group_pieces_piece_id_fkey"
            columns: ["piece_id"]
            isOneToOne: true
            referencedRelation: "feedback_to_rahat"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_group_pieces_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "feedback_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_groups: {
        Row: {
          answer: string | null
          answer_school_id: string | null
          answered_at: string | null
          answered_by: string | null
          ask: string
          id: string
          issue_url: string | null
          look: string
          made_at: string
          need: string | null
          place: string | null
          review_id: string
          title: string
          unsure: string | null
          why: string | null
        }
        Insert: {
          answer?: string | null
          answer_school_id?: string | null
          answered_at?: string | null
          answered_by?: string | null
          ask: string
          id?: string
          issue_url?: string | null
          look: string
          made_at?: string
          need?: string | null
          place?: string | null
          review_id: string
          title: string
          unsure?: string | null
          why?: string | null
        }
        Update: {
          answer?: string | null
          answer_school_id?: string | null
          answered_at?: string | null
          answered_by?: string | null
          ask?: string
          id?: string
          issue_url?: string | null
          look?: string
          made_at?: string
          need?: string | null
          place?: string | null
          review_id?: string
          title?: string
          unsure?: string | null
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_groups_answer_school_id_fkey"
            columns: ["answer_school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_groups_review_id_fkey"
            columns: ["review_id"]
            isOneToOne: false
            referencedRelation: "feedback_reviews"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_pictures: {
        Row: {
          created_at: string
          erase_tries: number
          erased_at: string | null
          erasing_since: string | null
          feedback_id: string
          last_day: string
          school_id: string
          sha256: string
          size_bytes: number
          storage_path: string
        }
        Insert: {
          created_at?: string
          erase_tries?: number
          erased_at?: string | null
          erasing_since?: string | null
          feedback_id: string
          last_day: string
          school_id: string
          sha256: string
          size_bytes: number
          storage_path: string
        }
        Update: {
          created_at?: string
          erase_tries?: number
          erased_at?: string | null
          erasing_since?: string | null
          feedback_id?: string
          last_day?: string
          school_id?: string
          sha256?: string
          size_bytes?: number
          storage_path?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_pictures_feedback_id_school_id_fkey"
            columns: ["feedback_id", "school_id"]
            isOneToOne: false
            referencedRelation: "feedback_to_rahat"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      feedback_reviews: {
        Row: {
          batch_id: string | null
          batch_sent_at: string | null
          brief: Json | null
          dropped: Json | null
          ended_at: string | null
          id: string
          input_tokens: number | null
          model: string | null
          output_tokens: number | null
          reason: string | null
          returned_at: string | null
          review: Json
          review_on: string
          sends: number
          started_at: string
          state: string
        }
        Insert: {
          batch_id?: string | null
          batch_sent_at?: string | null
          brief?: Json | null
          dropped?: Json | null
          ended_at?: string | null
          id?: string
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
          reason?: string | null
          returned_at?: string | null
          // Kept by hand: the generator writes NonNullable<Json> here; Json lets
          // lib/feedback/clock.ts insert the review it has already checked.
          review: Json
          review_on: string
          sends?: number
          started_at?: string
          state?: string
        }
        Update: {
          batch_id?: string | null
          batch_sent_at?: string | null
          brief?: Json | null
          dropped?: Json | null
          ended_at?: string | null
          id?: string
          input_tokens?: number | null
          model?: string | null
          output_tokens?: number | null
          reason?: string | null
          returned_at?: string | null
          review?: Json
          review_on?: string
          sends?: number
          started_at?: string
          state?: string
        }
        Relationships: []
      }
      family_detail_changes: {
        Row: {
          changed_at: string
          changed_by_guardian_id: string | null
          changed_by_name: string
          changed_by_relation: string | null
          changed_by_user: string | null
          field: string
          guardian_id: string | null
          id: string
          new_value: string | null
          old_value: string | null
          position: number | null
          school_id: string
          student_id: string
        }
        Insert: {
          changed_at?: string
          changed_by_guardian_id?: string | null
          changed_by_name: string
          changed_by_relation?: string | null
          changed_by_user?: string | null
          field: string
          guardian_id?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          position?: number | null
          school_id: string
          student_id: string
        }
        Update: {
          changed_at?: string
          changed_by_guardian_id?: string | null
          changed_by_name?: string
          changed_by_relation?: string | null
          changed_by_user?: string | null
          field?: string
          guardian_id?: string | null
          id?: string
          new_value?: string | null
          old_value?: string | null
          position?: number | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_detail_changes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "family_detail_changes_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      family_email_codes: {
        Row: {
          code_hash: string
          email: string
          expires_at: string
          guardian_id: string
          id: string
          school_id: string
          sent_at: string
          tries: number
          used_at: string | null
          user_id: string
        }
        Insert: {
          code_hash: string
          email: string
          expires_at: string
          guardian_id: string
          id?: string
          school_id: string
          sent_at?: string
          tries?: number
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          email?: string
          expires_at?: string
          guardian_id?: string
          id?: string
          school_id?: string
          sent_at?: string
          tries?: number
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "family_email_codes_guardian_id_school_id_fkey"
            columns: ["guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "family_email_codes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_to_rahat: {
        Row: {
          guardian_id: string | null
          id: string
          school_id: string
          sent_at: string
          sent_key: string
          side: string
          staff_id: string | null
          words: string
          written_by: string
        }
        Insert: {
          guardian_id?: string | null
          id?: string
          school_id: string
          sent_at?: string
          sent_key: string
          side: string
          staff_id?: string | null
          words: string
          written_by: string
        }
        Update: {
          guardian_id?: string | null
          id?: string
          school_id?: string
          sent_at?: string
          sent_key?: string
          side?: string
          staff_id?: string | null
          words?: string
          written_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "feedback_to_rahat_guardian_id_school_id_fkey"
            columns: ["guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "feedback_to_rahat_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_to_rahat_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      files: {
        Row: {
          content_type: string
          erased_at: string | null
          erasing_since: string | null
          id: string
          original_name: string
          school_id: string
          sha256: string
          size_bytes: number
          storage_path: string
          uploaded_at: string
          uploaded_by: string | null
        }
        Insert: {
          content_type: string
          erased_at?: string | null
          erasing_since?: string | null
          id?: string
          original_name: string
          school_id: string
          sha256: string
          size_bytes: number
          storage_path: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Update: {
          content_type?: string
          erased_at?: string | null
          erasing_since?: string | null
          id?: string
          original_name?: string
          school_id?: string
          sha256?: string
          size_bytes?: number
          storage_path?: string
          uploaded_at?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "files_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      fit_request_answers: {
        Row: {
          id: string
          kind: string
          request_id: string
          school_id: string
          side: string
          words: string
          written_at: string
          written_by: string
        }
        Insert: {
          id?: string
          kind: string
          request_id: string
          school_id: string
          side: string
          words: string
          written_at?: string
          written_by: string
        }
        Update: {
          id?: string
          kind?: string
          request_id?: string
          school_id?: string
          side?: string
          words?: string
          written_at?: string
          written_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "fit_request_answers_request_id_school_id_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "fit_requests"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      fit_requests: {
        Row: {
          asked_by: string
          card_ids: string[]
          id: string
          not_possible: string | null
          rahat_words: string | null
          read_at: string | null
          readings: number
          run_id: string | null
          school_id: string
          sent_at: string
          sent_key: string
          staff_id: string | null
          state: string
          updated_at: string
          words: string
        }
        Insert: {
          asked_by: string
          card_ids?: string[]
          id?: string
          not_possible?: string | null
          rahat_words?: string | null
          read_at?: string | null
          readings?: number
          run_id?: string | null
          school_id: string
          sent_at?: string
          sent_key: string
          staff_id?: string | null
          state?: string
          updated_at?: string
          words: string
        }
        Update: {
          asked_by?: string
          card_ids?: string[]
          id?: string
          not_possible?: string | null
          rahat_words?: string | null
          read_at?: string | null
          readings?: number
          run_id?: string | null
          school_id?: string
          sent_at?: string
          sent_key?: string
          staff_id?: string | null
          state?: string
          updated_at?: string
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "fit_requests_run_id_school_id_fkey"
            columns: ["run_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_runs"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "fit_requests_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "fit_requests_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      forms_signed_on_paper: {
        Row: {
          answer: string
          file_id: string
          id: string
          issue_id: string
          mistake_marked_at: string | null
          mistake_marked_by: string | null
          notice_id: string
          recorded_at: string
          recorded_by: string | null
          school_id: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          answer: string
          file_id: string
          id?: string
          issue_id: string
          mistake_marked_at?: string | null
          mistake_marked_by?: string | null
          notice_id: string
          recorded_at?: string
          recorded_by?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          answer?: string
          file_id?: string
          id?: string
          issue_id?: string
          mistake_marked_at?: string | null
          mistake_marked_by?: string | null
          notice_id?: string
          recorded_at?: string
          recorded_by?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "forms_signed_on_paper_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "forms_signed_on_paper_issue_id_school_id_fkey"
            columns: ["issue_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "forms_signed_on_paper_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "forms_signed_on_paper_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "forms_signed_on_paper_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      guardians: {
        Row: {
          address: string | null
          address_set_at: string | null
          blood_group: string | null
          confidence: number | null
          contact_email: string | null
          contact_email_set_at: string | null
          created_at: string
          email: string | null
          entered_via: string | null
          full_name: string
          id: string
          pan: string | null
          phone: string | null
          school_id: string
          source: string | null
          updated_at: string
          user_id: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          address?: string | null
          address_set_at?: string | null
          blood_group?: string | null
          confidence?: number | null
          contact_email?: string | null
          contact_email_set_at?: string | null
          created_at?: string
          email?: string | null
          entered_via?: string | null
          full_name: string
          id?: string
          pan?: string | null
          phone?: string | null
          school_id: string
          source?: string | null
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          address?: string | null
          address_set_at?: string | null
          blood_group?: string | null
          confidence?: number | null
          contact_email?: string | null
          contact_email_set_at?: string | null
          created_at?: string
          email?: string | null
          entered_via?: string | null
          full_name?: string
          id?: string
          pan?: string | null
          phone?: string | null
          school_id?: string
          source?: string | null
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "guardians_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "guardians_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      habit_arrangement: {
        Row: {
          because: string | null
          ended_at: string | null
          ended_by: string | null
          id: string
          key: string
          kind: string
          school_id: string
          started_at: string
          user_id: string
          value: NonNullable<Json>
        }
        Insert: {
          because?: string | null
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          key: string
          kind: string
          school_id: string
          started_at?: string
          user_id: string
          value?: NonNullable<Json>
        }
        Update: {
          because?: string | null
          ended_at?: string | null
          ended_by?: string | null
          id?: string
          key?: string
          kind?: string
          school_id?: string
          started_at?: string
          user_id?: string
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "habit_arrangement_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      habit_counts: {
        Row: {
          account_kind: string
          hour: number
          month: string
          school_id: string
          screen: string
          visits: number
          weekday: number
        }
        Insert: {
          account_kind: string
          hour: number
          month: string
          school_id: string
          screen: string
          visits?: number
          weekday: number
        }
        Update: {
          account_kind?: string
          hour?: number
          month?: string
          school_id?: string
          screen?: string
          visits?: number
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "habit_counts_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      habit_summaries: {
        Row: {
          created_at: string
          first_seen_on: string | null
          habits: NonNullable<Json>
          id: string
          school_days: number
          school_id: string
          scores: NonNullable<Json>
          steady: NonNullable<Json>
          summarised_on: string
          user_id: string
        }
        Insert: {
          created_at?: string
          first_seen_on?: string | null
          habits?: NonNullable<Json>
          id?: string
          school_days?: number
          school_id: string
          scores?: NonNullable<Json>
          steady?: NonNullable<Json>
          summarised_on: string
          user_id: string
        }
        Update: {
          created_at?: string
          first_seen_on?: string | null
          habits?: NonNullable<Json>
          id?: string
          school_days?: number
          school_id?: string
          scores?: NonNullable<Json>
          steady?: NonNullable<Json>
          summarised_on?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "habit_summaries_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      habit_visits: {
        Row: {
          from_screen: string | null
          id: number
          school_id: string
          screen: string
          subject_id: string | null
          subject_kind: string | null
          user_id: string
          visited_at: string
        }
        Insert: {
          from_screen?: string | null
          id?: never
          school_id: string
          screen: string
          subject_id?: string | null
          subject_kind?: string | null
          user_id: string
          visited_at?: string
        }
        Update: {
          from_screen?: string | null
          id?: never
          school_id?: string
          screen?: string
          subject_id?: string | null
          subject_kind?: string | null
          user_id?: string
          visited_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "habit_visits_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      handover_notes: {
        Row: {
          body: string
          id: string
          leaver_id: string
          part: string
          ref: string
          school_id: string
          written_at: string
        }
        Insert: {
          body: string
          id?: string
          leaver_id: string
          part: string
          ref: string
          school_id: string
          written_at?: string
        }
        Update: {
          body?: string
          id?: string
          leaver_id?: string
          part?: string
          ref?: string
          school_id?: string
          written_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "handover_notes_leaver_id_school_id_fkey"
            columns: ["leaver_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "handover_notes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      homework: {
        Row: {
          body: string
          changed_at: string | null
          changed_by: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          due_on: string
          id: string
          request_key: string
          school_id: string
          session_id: string
          set_by: string
          teaching_group_id: string
        }
        Insert: {
          body: string
          changed_at?: string | null
          changed_by?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_on: string
          id?: string
          request_key: string
          school_id: string
          session_id: string
          set_by: string
          teaching_group_id: string
        }
        Update: {
          body?: string
          changed_at?: string | null
          changed_by?: string | null
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          due_on?: string
          id?: string
          request_key?: string
          school_id?: string
          session_id?: string
          set_by?: string
          teaching_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_changed_by_school_id_fkey"
            columns: ["changed_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_deleted_by_school_id_fkey"
            columns: ["deleted_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "homework_set_by_school_id_fkey"
            columns: ["set_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_teaching_group_id_session_id_school_id_fkey"
            columns: ["teaching_group_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      homework_files: {
        Row: {
          added_at: string
          content_type: string
          file_id: string
          homework_id: string
          id: string
          name: string
          position: number
          removed_at: string | null
          school_id: string
        }
        Insert: {
          added_at?: string
          content_type: string
          file_id: string
          homework_id: string
          id?: string
          name: string
          position: number
          removed_at?: string | null
          school_id: string
        }
        Update: {
          added_at?: string
          content_type?: string
          file_id?: string
          homework_id?: string
          id?: string
          name?: string
          position?: number
          removed_at?: string | null
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_files_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_files_homework_id_school_id_fkey"
            columns: ["homework_id", "school_id"]
            isOneToOne: false
            referencedRelation: "homework"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      homework_handed_in: {
        Row: {
          changed_at: string | null
          handed_in_at: string
          handed_in_by: string | null
          homework_id: string
          school_id: string
          student_id: string
        }
        Insert: {
          changed_at?: string | null
          handed_in_at?: string
          handed_in_by?: string | null
          homework_id: string
          school_id: string
          student_id: string
        }
        Update: {
          changed_at?: string | null
          handed_in_at?: string
          handed_in_by?: string | null
          homework_id?: string
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_handed_in_homework_id_school_id_fkey"
            columns: ["homework_id", "school_id"]
            isOneToOne: false
            referencedRelation: "homework"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_handed_in_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      homework_handed_in_files: {
        Row: {
          added_at: string
          content_type: string
          file_id: string
          homework_id: string
          id: string
          name: string
          position: number
          removed_at: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          added_at?: string
          content_type: string
          file_id: string
          homework_id: string
          id?: string
          name: string
          position: number
          removed_at?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          added_at?: string
          content_type?: string
          file_id?: string
          homework_id?: string
          id?: string
          name?: string
          position?: number
          removed_at?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_handed_in_files_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_handed_in_files_homework_id_school_id_fkey"
            columns: ["homework_id", "school_id"]
            isOneToOne: false
            referencedRelation: "homework"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_handed_in_files_homework_id_student_id_fkey"
            columns: ["homework_id", "student_id"]
            isOneToOne: false
            referencedRelation: "homework_handed_in"
            referencedColumns: ["homework_id", "student_id"]
          },
          {
            foreignKeyName: "homework_handed_in_files_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      homework_not_done: {
        Row: {
          homework_id: string
          marked_at: string
          marked_by: string
          school_id: string
          student_id: string
        }
        Insert: {
          homework_id: string
          marked_at?: string
          marked_by: string
          school_id: string
          student_id: string
        }
        Update: {
          homework_id?: string
          marked_at?: string
          marked_by?: string
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "homework_not_done_homework_id_school_id_fkey"
            columns: ["homework_id", "school_id"]
            isOneToOne: false
            referencedRelation: "homework"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_not_done_marked_by_school_id_fkey"
            columns: ["marked_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "homework_not_done_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      house_points: {
        Row: {
          created_at: string
          given_by: string | null
          given_on: string
          group_id: string
          id: string
          points: number
          reason: string | null
          request_key: string
          school_id: string
          taken_back_at: string | null
          taken_back_by: string | null
        }
        Insert: {
          created_at?: string
          given_by?: string | null
          given_on: string
          group_id: string
          id?: string
          points: number
          reason?: string | null
          request_key: string
          school_id: string
          taken_back_at?: string | null
          taken_back_by?: string | null
        }
        Update: {
          created_at?: string
          given_by?: string | null
          given_on?: string
          group_id?: string
          id?: string
          points?: number
          reason?: string | null
          request_key?: string
          school_id?: string
          taken_back_at?: string | null
          taken_back_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "house_points_given_by_school_id_fkey"
            columns: ["given_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "house_points_group_id_school_id_fkey"
            columns: ["group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "house_points_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "house_points_taken_back_by_school_id_fkey"
            columns: ["taken_back_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      identity_claims: {
        Row: {
          claim_type: string
          confidence: number | null
          created_at: string
          entered_via: string | null
          id: string
          school_id: string
          sensitivity_tier: string | null
          source: string | null
          source_document_id: string | null
          student_id: string
          updated_at: string
          valid_from: string | null
          valid_to: string | null
          value: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          claim_type: string
          confidence?: number | null
          created_at?: string
          entered_via?: string | null
          id?: string
          school_id: string
          sensitivity_tier?: string | null
          source?: string | null
          source_document_id?: string | null
          student_id: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
          value: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          claim_type?: string
          confidence?: number | null
          created_at?: string
          entered_via?: string | null
          id?: string
          school_id?: string
          sensitivity_tier?: string | null
          source?: string | null
          source_document_id?: string | null
          student_id?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
          value?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "identity_claims_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "identity_claims_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "identity_claims_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "identity_claims_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      import_records: {
        Row: {
          id: number
          imported_at: string
          kind: string
          rahat_id: string
          school_id: string
          source: string
          source_id: string
        }
        Insert: {
          id?: never
          imported_at?: string
          kind: string
          rahat_id: string
          school_id: string
          source: string
          source_id: string
        }
        Update: {
          id?: never
          imported_at?: string
          kind?: string
          rahat_id?: string
          school_id?: string
          source?: string
          source_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "import_records_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      issue_requests: {
        Row: {
          closed_at: string | null
          closed_by: string | null
          id: string
          kind: string
          note: string | null
          school_id: string
          section_id: string
          sent_at: string
          sent_by: string | null
          title: string
        }
        Insert: {
          closed_at?: string | null
          closed_by?: string | null
          id?: string
          kind: string
          note?: string | null
          school_id: string
          section_id: string
          sent_at?: string
          sent_by?: string | null
          title: string
        }
        Update: {
          closed_at?: string | null
          closed_by?: string | null
          id?: string
          kind?: string
          note?: string | null
          school_id?: string
          section_id?: string
          sent_at?: string
          sent_by?: string | null
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "issue_requests_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issue_requests_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      issued_documents: {
        Row: {
          family_visible_from: string | null
          id: string
          issued_at: string
          issued_by: string | null
          issued_on: string
          kind: string
          layout_id: string | null
          number: string
          pdf_file_id: string | null
          printed_at: string | null
          replaces_id: string | null
          school_id: string
          seq: number
          session_id: string
          source_document_id: string | null
          staff_id: string | null
          student_id: string | null
          term_id: string | null
          title: string
          verification_hash: string
        }
        Insert: {
          family_visible_from?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          issued_on: string
          kind: string
          layout_id?: string | null
          number: string
          pdf_file_id?: string | null
          printed_at?: string | null
          replaces_id?: string | null
          school_id: string
          seq: number
          session_id: string
          source_document_id?: string | null
          staff_id?: string | null
          student_id?: string | null
          term_id?: string | null
          title: string
          verification_hash: string
        }
        Update: {
          family_visible_from?: string | null
          id?: string
          issued_at?: string
          issued_by?: string | null
          issued_on?: string
          kind?: string
          layout_id?: string | null
          number?: string
          pdf_file_id?: string | null
          printed_at?: string | null
          replaces_id?: string | null
          school_id?: string
          seq?: number
          session_id?: string
          source_document_id?: string | null
          staff_id?: string | null
          student_id?: string | null
          term_id?: string | null
          title?: string
          verification_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "issued_documents_layout_id_school_id_fkey"
            columns: ["layout_id", "school_id"]
            isOneToOne: false
            referencedRelation: "document_layouts"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "issued_documents_pdf_file_id_school_id_fkey"
            columns: ["pdf_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "issued_documents_replaces_id_fkey"
            columns: ["replaces_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_documents_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "issued_documents_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "issued_documents_source_document_id_school_id_fkey"
            columns: ["source_document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "issued_documents_staff_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "issued_documents_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "issued_documents_term_fkey"
            columns: ["term_id", "school_id"]
            isOneToOne: false
            referencedRelation: "session_terms"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leave_emergencies: {
        Row: {
          absence_id: string
          corrected_at: string | null
          corrected_by: string | null
          created_at: string
          decided_at: string | null
          decided_by: string | null
          ends_on: string
          note: string | null
          pay: string | null
          reason: string | null
          school_id: string
          staff_id: string
          starts_on: string
        }
        Insert: {
          absence_id: string
          corrected_at?: string | null
          corrected_by?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          ends_on: string
          note?: string | null
          pay?: string | null
          reason?: string | null
          school_id: string
          staff_id: string
          starts_on: string
        }
        Update: {
          absence_id?: string
          corrected_at?: string | null
          corrected_by?: string | null
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          ends_on?: string
          note?: string | null
          pay?: string | null
          reason?: string | null
          school_id?: string
          staff_id?: string
          starts_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_emergencies_absence_id_school_id_fkey"
            columns: ["absence_id", "school_id"]
            isOneToOne: true
            referencedRelation: "staff_absences"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_emergencies_corrected_by_fkey"
            columns: ["corrected_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_emergencies_decided_by_school_id_fkey"
            columns: ["decided_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_emergencies_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_emergencies_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leave_holiday_rules: {
        Row: {
          counts: boolean
          from_day: string
          id: string
          school_id: string
          set_at: string
          set_by: string
        }
        Insert: {
          counts: boolean
          from_day: string
          id?: string
          school_id: string
          set_at?: string
          set_by: string
        }
        Update: {
          counts?: boolean
          from_day?: string
          id?: string
          school_id?: string
          set_at?: string
          set_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_holiday_rules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_holiday_rules_set_by_school_id_fkey"
            columns: ["set_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leave_plan_changes: {
        Row: {
          absence_id: string
          applied_at: string
          applied_by: string
          assignment_ids: string[]
          ended_at: string | null
          ended_by: string | null
          ended_on: string | null
          from_on: string
          id: string
          kind: string
          leave_staff_id: string
          lesson_ids: string[]
          post_id: string | null
          school_id: string
          section_id: string | null
          staff_id: string
          teaching_group_id: string | null
          to_on: string
        }
        Insert: {
          absence_id: string
          applied_at?: string
          applied_by: string
          assignment_ids?: string[]
          ended_at?: string | null
          ended_by?: string | null
          ended_on?: string | null
          from_on: string
          id?: string
          kind: string
          leave_staff_id: string
          lesson_ids?: string[]
          post_id?: string | null
          school_id: string
          section_id?: string | null
          staff_id: string
          teaching_group_id?: string | null
          to_on: string
        }
        Update: {
          absence_id?: string
          applied_at?: string
          applied_by?: string
          assignment_ids?: string[]
          ended_at?: string | null
          ended_by?: string | null
          ended_on?: string | null
          from_on?: string
          id?: string
          kind?: string
          leave_staff_id?: string
          lesson_ids?: string[]
          post_id?: string | null
          school_id?: string
          section_id?: string | null
          staff_id?: string
          teaching_group_id?: string | null
          to_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_plan_changes_absence_id_school_id_fkey"
            columns: ["absence_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_absences"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_applied_by_school_id_fkey"
            columns: ["applied_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_ended_by_fkey"
            columns: ["ended_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_leave_staff_id_school_id_fkey"
            columns: ["leave_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_teaching_group_id_school_id_fkey"
            columns: ["teaching_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_plan_changes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_staff_days: {
        Row: {
          days: number | null
          id: string
          leave_type_id: string
          school_id: string
          staff_id: string
          taken_before: number
          updated_at: string
          updated_by: string
          year_starts_on: string
        }
        Insert: {
          days?: number | null
          id?: string
          leave_type_id: string
          school_id: string
          staff_id: string
          taken_before?: number
          updated_at?: string
          updated_by: string
          year_starts_on: string
        }
        Update: {
          days?: number | null
          id?: string
          leave_type_id?: string
          school_id?: string
          staff_id?: string
          taken_before?: number
          updated_at?: string
          updated_by?: string
          year_starts_on?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_staff_days_leave_type_id_school_id_fkey"
            columns: ["leave_type_id", "school_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_staff_days_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_staff_days_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leave_staff_days_updated_by_school_id_fkey"
            columns: ["updated_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leave_types: {
        Row: {
          allowance: string
          built_in_key: string | null
          counts: string
          created_at: string
          days: number | null
          emergency_order: number | null
          id: string
          name: string
          paid: boolean
          retired_at: string | null
          school_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          allowance: string
          built_in_key?: string | null
          counts?: string
          created_at?: string
          days?: number | null
          emergency_order?: number | null
          id?: string
          name: string
          paid: boolean
          retired_at?: string | null
          school_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          allowance?: string
          built_in_key?: string | null
          counts?: string
          created_at?: string
          days?: number | null
          emergency_order?: number | null
          id?: string
          name?: string
          paid?: boolean
          retired_at?: string | null
          school_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "leave_types_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      leave_year_rules: {
        Row: {
          from_day: string
          id: string
          school_id: string
          set_at: string
          set_by: string
          starts_month: number | null
        }
        Insert: {
          from_day: string
          id?: string
          school_id: string
          set_at?: string
          set_by: string
          starts_month?: number | null
        }
        Update: {
          from_day?: string
          id?: string
          school_id?: string
          set_at?: string
          set_by?: string
          starts_month?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "leave_year_rules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leave_year_rules_set_by_school_id_fkey"
            columns: ["set_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leaver_file_pieces: {
        Row: {
          dropped_at: string | null
          dropped_by: string | null
          excerpt_id: string | null
          id: string
          part: string
          passage: string
          reason: string
          ref: string
          school_id: string
          sort_id: string
        }
        Insert: {
          dropped_at?: string | null
          dropped_by?: string | null
          excerpt_id?: string | null
          id?: string
          part: string
          passage: string
          reason?: string
          ref: string
          school_id: string
          sort_id: string
        }
        Update: {
          dropped_at?: string | null
          dropped_by?: string | null
          excerpt_id?: string | null
          id?: string
          part?: string
          passage?: string
          reason?: string
          ref?: string
          school_id?: string
          sort_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leaver_file_pieces_excerpt_id_school_id_fkey"
            columns: ["excerpt_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leaver_file_pieces_sort_id_school_id_fkey"
            columns: ["sort_id", "school_id"]
            isOneToOne: false
            referencedRelation: "leaver_file_sorts"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leaver_file_sorts: {
        Row: {
          at: string
          by: string
          changed_by: string | null
          document_id: string
          id: string
          leaver_id: string
          part: string | null
          reason: string
          ref: string | null
          school_id: string
          unsure: string | null
          version_no: number
        }
        Insert: {
          at?: string
          by: string
          changed_by?: string | null
          document_id: string
          id?: string
          leaver_id: string
          part?: string | null
          reason?: string
          ref?: string | null
          school_id: string
          unsure?: string | null
          version_no?: number
        }
        Update: {
          at?: string
          by?: string
          changed_by?: string | null
          document_id?: string
          id?: string
          leaver_id?: string
          part?: string | null
          reason?: string
          ref?: string | null
          school_id?: string
          unsure?: string | null
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "leaver_file_sorts_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leaver_file_sorts_leaver_id_school_id_fkey"
            columns: ["leaver_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leaver_file_sorts_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      lessons: {
        Row: {
          created_at: string
          id: string
          one_time: boolean
          period_id: string
          room_id: string | null
          school_id: string
          session_id: string
          staff_id: string
          teaching_group_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
          weekday: number
        }
        Insert: {
          created_at?: string
          id?: string
          one_time?: boolean
          period_id: string
          room_id?: string | null
          school_id: string
          session_id: string
          staff_id: string
          teaching_group_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
          weekday: number
        }
        Update: {
          created_at?: string
          id?: string
          one_time?: boolean
          period_id?: string
          room_id?: string | null
          school_id?: string
          session_id?: string
          staff_id?: string
          teaching_group_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
          weekday?: number
        }
        Relationships: [
          {
            foreignKeyName: "lessons_period_id_session_id_school_id_fkey"
            columns: ["period_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "timetable_periods"
            referencedColumns: ["id", "session_id", "school_id"]
          },
          {
            foreignKeyName: "lessons_room_id_school_id_fkey"
            columns: ["room_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "lessons_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "lessons_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "lessons_teaching_group_id_session_id_school_id_fkey"
            columns: ["teaching_group_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      library_books: {
        Row: {
          author: string | null
          created_at: string
          id: string
          isbn: string | null
          publisher: string | null
          school_id: string
          shelf: string | null
          subject: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author?: string | null
          created_at?: string
          id?: string
          isbn?: string | null
          publisher?: string | null
          school_id: string
          shelf?: string | null
          subject?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          author?: string | null
          created_at?: string
          id?: string
          isbn?: string | null
          publisher?: string | null
          school_id?: string
          shelf?: string | null
          subject?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_books_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      library_copies: {
        Row: {
          accession_no: string | null
          book_id: string
          created_at: string
          id: string
          reference_only: boolean
          school_id: string
          standing: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accession_no?: string | null
          book_id: string
          created_at?: string
          id?: string
          reference_only?: boolean
          school_id: string
          standing?: string
          updated_at?: string
        }
        Update: {
          accession_no?: string | null
          book_id?: string
          created_at?: string
          id?: string
          reference_only?: boolean
          school_id?: string
          standing?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_copies_book_id_school_id_fkey"
            columns: ["book_id", "school_id"]
            isOneToOne: false
            referencedRelation: "library_books"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "library_copies_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      library_late_fee_rules: {
        Row: {
          amount: number | null
          charged: string
          created_at: string
          most: number | null
          school_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          charged: string
          created_at?: string
          most?: number | null
          school_id: string
          updated_at?: string
        }
        Update: {
          amount?: number | null
          charged?: string
          created_at?: string
          most?: number | null
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_late_fee_rules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: true
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      library_late_fees: {
        Row: {
          amount: number
          created_at: string
          days: number
          id: string
          loan_id: string
          month: string
          paid_at: string | null
          paid_to: string | null
          school_id: string
          session_id: string | null
          student_id: string
          taken: number
          waived_at: string | null
          waived_by: string | null
          waived_reason: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          days: number
          id?: string
          loan_id: string
          month: string
          paid_at?: string | null
          paid_to?: string | null
          school_id: string
          session_id?: string | null
          student_id: string
          taken?: number
          waived_at?: string | null
          waived_by?: string | null
          waived_reason?: string | null
        }
        Update: {
          amount?: number
          created_at?: string
          days?: number
          id?: string
          loan_id?: string
          month?: string
          paid_at?: string | null
          paid_to?: string | null
          school_id?: string
          session_id?: string | null
          student_id?: string
          taken?: number
          waived_at?: string | null
          waived_by?: string | null
          waived_reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "library_late_fees_loan_id_fkey"
            columns: ["loan_id"]
            isOneToOne: true
            referencedRelation: "library_loans"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_late_fees_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_late_fees_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "library_late_fees_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      library_loans: {
        Row: {
          allowed_by: string | null
          copy_id: string
          created_at: string
          days_kept_late: number
          due_before: string[]
          due_on: string
          ended_by: string | null
          ended_on: string | null
          id: string
          issued_by: string | null
          issued_on: string
          late_fee_amount: number | null
          late_fee_charged: string | null
          late_fee_most: number | null
          late_from: string | null
          outcome: string | null
          renewals: number
          renewed_on: string[]
          school_id: string
          staff_id: string | null
          student_id: string | null
          told_before: string[]
          told_due: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_by?: string | null
          copy_id: string
          created_at?: string
          days_kept_late?: number
          due_before?: string[]
          due_on: string
          ended_by?: string | null
          ended_on?: string | null
          id?: string
          issued_by?: string | null
          issued_on: string
          late_fee_amount?: number | null
          late_fee_charged?: string | null
          late_fee_most?: number | null
          late_from?: string | null
          outcome?: string | null
          renewals?: number
          renewed_on?: string[]
          school_id: string
          staff_id?: string | null
          student_id?: string | null
          told_before?: string[]
          told_due?: string | null
          updated_at?: string
        }
        Update: {
          allowed_by?: string | null
          copy_id?: string
          created_at?: string
          days_kept_late?: number
          due_before?: string[]
          due_on?: string
          ended_by?: string | null
          ended_on?: string | null
          id?: string
          issued_by?: string | null
          issued_on?: string
          late_fee_amount?: number | null
          late_fee_charged?: string | null
          late_fee_most?: number | null
          late_from?: string | null
          outcome?: string | null
          renewals?: number
          renewed_on?: string[]
          school_id?: string
          staff_id?: string | null
          student_id?: string | null
          told_before?: string[]
          told_due?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_loans_copy_id_school_id_fkey"
            columns: ["copy_id", "school_id"]
            isOneToOne: false
            referencedRelation: "library_copies"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "library_loans_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "library_loans_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "library_loans_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      library_rules: {
        Row: {
          books_at_once: number
          borrower: string
          class_level_id: string | null
          created_at: string
          id: string
          loan_days: number
          renewals: number
          school_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          books_at_once: number
          borrower: string
          class_level_id?: string | null
          created_at?: string
          id?: string
          loan_days: number
          renewals: number
          school_id: string
          updated_at?: string
        }
        Update: {
          books_at_once?: number
          borrower?: string
          class_level_id?: string | null
          created_at?: string
          id?: string
          loan_days?: number
          renewals?: number
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "library_rules_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "library_rules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      long_leave_plans: {
        Row: {
          leave_id: string
          made_at: string | null
          made_from: string | null
          model: string | null
          plan: Json | null
          school_id: string
          tries: number
          tries_on: string
          writing_from: string | null
          writing_id: string | null
          writing_since: string | null
        }
        Insert: {
          leave_id: string
          made_at?: string | null
          made_from?: string | null
          model?: string | null
          plan?: Json | null
          school_id: string
          tries?: number
          tries_on: string
          writing_from?: string | null
          writing_id?: string | null
          writing_since?: string | null
        }
        Update: {
          leave_id?: string
          made_at?: string | null
          made_from?: string | null
          model?: string | null
          plan?: Json | null
          school_id?: string
          tries?: number
          tries_on?: string
          writing_from?: string | null
          writing_id?: string | null
          writing_since?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "long_leave_plans_leave_id_fkey"
            columns: ["leave_id"]
            isOneToOne: true
            referencedRelation: "staff_leaves"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "long_leave_plans_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      marks: {
        Row: {
          assessment_id: string
          created_at: string
          id: string
          mark_changed_at: string | null
          mark_first_given_at: string | null
          notes: string | null
          obtained_marks: number | null
          school_id: string
          status: string
          student_id: string
          updated_at: string
        }
        Insert: {
          assessment_id: string
          created_at?: string
          id?: string
          mark_changed_at?: string | null
          mark_first_given_at?: string | null
          notes?: string | null
          obtained_marks?: number | null
          school_id: string
          status?: string
          student_id: string
          updated_at?: string
        }
        Update: {
          assessment_id?: string
          created_at?: string
          id?: string
          mark_changed_at?: string | null
          mark_first_given_at?: string | null
          notes?: string | null
          obtained_marks?: number | null
          school_id?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marks_assessment_id_school_id_fkey"
            columns: ["assessment_id", "school_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "marks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      medical_visits: {
        Row: {
          came_at: string
          came_on: string
          came_typed: boolean
          details: string | null
          finished_at: string | null
          finished_by_name: string | null
          finished_by_staff_id: string | null
          given: string | null
          id: string
          in_error_at: string | null
          in_error_by_name: string | null
          in_error_by_staff_id: string | null
          left_at: string | null
          left_typed: boolean
          outcome: string | null
          reason: string
          request_key: string
          school_id: string
          student_id: string
          told_family: boolean
          written_at: string
          written_by_name: string
          written_by_staff_id: string | null
        }
        Insert: {
          came_at: string
          came_on: string
          came_typed?: boolean
          details?: string | null
          finished_at?: string | null
          finished_by_name?: string | null
          finished_by_staff_id?: string | null
          given?: string | null
          id?: string
          in_error_at?: string | null
          in_error_by_name?: string | null
          in_error_by_staff_id?: string | null
          left_at?: string | null
          left_typed?: boolean
          outcome?: string | null
          reason: string
          request_key: string
          school_id: string
          student_id: string
          told_family?: boolean
          written_at?: string
          written_by_name: string
          written_by_staff_id?: string | null
        }
        Update: {
          came_at?: string
          came_on?: string
          came_typed?: boolean
          details?: string | null
          finished_at?: string | null
          finished_by_name?: string | null
          finished_by_staff_id?: string | null
          given?: string | null
          id?: string
          in_error_at?: string | null
          in_error_by_name?: string | null
          in_error_by_staff_id?: string | null
          left_at?: string | null
          left_typed?: boolean
          outcome?: string | null
          reason?: string
          request_key?: string
          school_id?: string
          student_id?: string
          told_family?: boolean
          written_at?: string
          written_by_name?: string
          written_by_staff_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "medical_visits_finished_by_staff_id_fkey"
            columns: ["finished_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medical_visits_in_error_by_staff_id_fkey"
            columns: ["in_error_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medical_visits_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "medical_visits_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "medical_visits_written_by_staff_id_fkey"
            columns: ["written_by_staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_cant_come: {
        Row: {
          answered_at: string
          answered_by: string | null
          id: string
          meeting_id: string
          on_date: string
          school_id: string
          staff_id: string | null
          student_id: string | null
        }
        Insert: {
          answered_at?: string
          answered_by?: string | null
          id?: string
          meeting_id: string
          on_date: string
          school_id: string
          staff_id?: string | null
          student_id?: string | null
        }
        Update: {
          answered_at?: string
          answered_by?: string | null
          id?: string
          meeting_id?: string
          on_date?: string
          school_id?: string
          staff_id?: string | null
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "meeting_cant_come_meeting_id_school_id_fkey"
            columns: ["meeting_id", "school_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "meeting_cant_come_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "meeting_cant_come_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "meeting_cant_come_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      meeting_days_off: {
        Row: {
          cancelled_at: string
          meeting_id: string
          on_date: string
          school_id: string
        }
        Insert: {
          cancelled_at?: string
          meeting_id: string
          on_date: string
          school_id: string
        }
        Update: {
          cancelled_at?: string
          meeting_id?: string
          on_date?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "meeting_days_off_meeting_id_school_id_fkey"
            columns: ["meeting_id", "school_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "meeting_days_off_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      meeting_invites: {
        Row: {
          audience: string
          created_at: string
          id: string
          label: string
          meeting_id: string
          school_id: string
          targets: string[]
        }
        Insert: {
          audience: string
          created_at?: string
          id?: string
          label: string
          meeting_id: string
          school_id: string
          targets?: string[]
        }
        Update: {
          audience?: string
          created_at?: string
          id?: string
          label?: string
          meeting_id?: string
          school_id?: string
          targets?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "meeting_invites_meeting_id_school_id_fkey"
            columns: ["meeting_id", "school_id"]
            isOneToOne: false
            referencedRelation: "meetings"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "meeting_invites_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      meetings: {
        Row: {
          card_id: string | null
          cancelled_at: string | null
          changed_at: string
          created_at: string
          id: string
          link: string | null
          minutes: number
          note: string
          organiser_staff_id: string
          place: string | null
          request_key: string
          school_id: string
          starts_at: string
          starts_on: string
          title: string
          until_on: string | null
          weekdays: number[]
        }
        Insert: {
          card_id?: string | null
          cancelled_at?: string | null
          changed_at?: string
          created_at?: string
          id?: string
          link?: string | null
          minutes: number
          note?: string
          organiser_staff_id: string
          place?: string | null
          request_key: string
          school_id: string
          starts_at: string
          starts_on: string
          title: string
          until_on?: string | null
          weekdays?: number[]
        }
        Update: {
          card_id?: string | null
          cancelled_at?: string | null
          changed_at?: string
          created_at?: string
          id?: string
          link?: string | null
          minutes?: number
          note?: string
          organiser_staff_id?: string
          place?: string | null
          request_key?: string
          school_id?: string
          starts_at?: string
          starts_on?: string
          title?: string
          until_on?: string | null
          weekdays?: number[]
        }
        Relationships: [
          {
            foreignKeyName: "meetings_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "meetings_organiser_staff_id_school_id_fkey"
            columns: ["organiser_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "meetings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      next_year_list_children: {
        Row: {
          admission_id: string
          filled_by: string
          from_class_level_id: string
          id: string
          list_id: string
          outcome: string | null
          school_id: string
          session_id: string
          set_at: string
          set_by: string | null
          student_id: string
          to_section_id: string | null
        }
        ComputedFields: never
        Insert: {
          admission_id: string
          filled_by: string
          from_class_level_id: string
          id?: string
          list_id: string
          outcome?: string | null
          school_id: string
          session_id: string
          set_at?: string
          set_by?: string | null
          student_id: string
          to_section_id?: string | null
        }
        Update: {
          admission_id?: string
          filled_by?: string
          from_class_level_id?: string
          id?: string
          list_id?: string
          outcome?: string | null
          school_id?: string
          session_id?: string
          set_at?: string
          set_by?: string | null
          student_id?: string
          to_section_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "next_year_list_children_admission_id_student_id_school_id_fkey"
            columns: ["admission_id", "student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_admissions"
            referencedColumns: ["id", "student_id", "school_id"]
          },
          {
            foreignKeyName: "next_year_list_children_from_class_level_id_school_id_fkey"
            columns: ["from_class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "next_year_list_children_list_id_session_id_school_id_fkey"
            columns: ["list_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "next_year_lists"
            referencedColumns: ["id", "session_id", "school_id"]
          },
          {
            foreignKeyName: "next_year_list_children_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "next_year_list_children_set_by_school_id_fkey"
            columns: ["set_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "next_year_list_children_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "next_year_list_children_to_section_id_session_id_school_id_fkey"
            columns: ["to_section_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      next_year_lists: {
        Row: {
          class_level_id: string
          filled_at: string | null
          id: string
          opened_at: string
          opened_by: string | null
          saved_at: string | null
          saved_by: string | null
          school_id: string
          session_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          class_level_id: string
          filled_at?: string | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          saved_at?: string | null
          saved_by?: string | null
          school_id: string
          session_id: string
          status?: string
        }
        Update: {
          class_level_id?: string
          filled_at?: string | null
          id?: string
          opened_at?: string
          opened_by?: string | null
          saved_at?: string | null
          saved_by?: string | null
          school_id?: string
          session_id?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "next_year_lists_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "next_year_lists_opened_by_school_id_fkey"
            columns: ["opened_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "next_year_lists_saved_by_school_id_fkey"
            columns: ["saved_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "next_year_lists_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "next_year_lists_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      note_tellings: {
        Row: {
          answers: Json | null
          card_id: string | null
          chain_id: string
          checked_by: string
          decided_at: string | null
          id: string
          judged_at: string
          note_id: string | null
          school_id: string
          section_label: string | null
          sent_as: string | null
          sent_at: string | null
          sent_by: string | null
          sent_by_name: string | null
          state: string
          student_id: string
          verdict: string
          words: string | null
          writer_user_id: string | null
          wrong_at: string | null
          wrong_by: string | null
        }
        Insert: {
          answers?: Json | null
          card_id?: string | null
          chain_id: string
          checked_by: string
          decided_at?: string | null
          id?: string
          judged_at?: string
          note_id?: string | null
          school_id: string
          section_label?: string | null
          sent_as?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_by_name?: string | null
          state: string
          student_id: string
          verdict: string
          words?: string | null
          writer_user_id?: string | null
          wrong_at?: string | null
          wrong_by?: string | null
        }
        Update: {
          answers?: Json | null
          card_id?: string | null
          chain_id?: string
          checked_by?: string
          decided_at?: string | null
          id?: string
          judged_at?: string
          note_id?: string | null
          school_id?: string
          section_label?: string | null
          sent_as?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_by_name?: string | null
          state?: string
          student_id?: string
          verdict?: string
          words?: string | null
          writer_user_id?: string | null
          wrong_at?: string | null
          wrong_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "note_tellings_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "note_tellings_note_id_school_id_fkey"
            columns: ["note_id", "school_id"]
            isOneToOne: false
            referencedRelation: "record_notes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "note_tellings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "note_tellings_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      notice_added_files: {
        Row: {
          content_type: string
          file_id: string
          id: string
          name: string
          notice_id: string
          position: number
          school_id: string
        }
        Insert: {
          content_type: string
          file_id: string
          id?: string
          name: string
          notice_id: string
          position: number
          school_id: string
        }
        Update: {
          content_type?: string
          file_id?: string
          id?: string
          name?: string
          notice_id?: string
          position?: number
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_added_files_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_added_files_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      notice_attachments: {
        Row: {
          asks_file: string | null
          families_sign: number | null
          issue_id: string | null
          notice_id: string
          school_id: string
          template_document_id: string | null
          template_title: string | null
        }
        Insert: {
          asks_file?: string | null
          families_sign?: number | null
          issue_id?: string | null
          notice_id: string
          school_id: string
          template_document_id?: string | null
          template_title?: string | null
        }
        Update: {
          asks_file?: string | null
          families_sign?: number | null
          issue_id?: string | null
          notice_id?: string
          school_id?: string
          template_document_id?: string | null
          template_title?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notice_attachments_issue_id_school_id_fkey"
            columns: ["issue_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_attachments_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_attachments_template_document_id_school_id_fkey"
            columns: ["template_document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      notice_copies: {
        Row: {
          document_id: string
          notice_id: string
          school_id: string
          staff_id: string
        }
        Insert: {
          document_id: string
          notice_id: string
          school_id: string
          staff_id: string
        }
        Update: {
          document_id?: string
          notice_id?: string
          school_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notice_copies_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "workspace_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_copies_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_copies_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      notice_files: {
        Row: {
          file_id: string
          given_at: string
          given_by: string | null
          id: string
          notice_id: string
          school_id: string
          staff_id: string | null
          student_id: string | null
        }
        Insert: {
          file_id: string
          given_at?: string
          given_by?: string | null
          id?: string
          notice_id: string
          school_id: string
          staff_id?: string | null
          student_id?: string | null
        }
        Update: {
          file_id?: string
          given_at?: string
          given_by?: string | null
          id?: string
          notice_id?: string
          school_id?: string
          staff_id?: string | null
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notice_files_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_files_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_files_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_files_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      leaver_files: {
        Row: {
          chosen_at: string | null
          chosen_by: string | null
          chosen_id: string | null
          followed_at: string | null
          part_documents: string[]
          passed_at: string | null
          passed_documents: string[]
          passed_holders: NonNullable<Json>
          passed_to: string | null
          school_id: string
          staff_id: string
        }
        Insert: {
          chosen_at?: string | null
          chosen_by?: string | null
          chosen_id?: string | null
          followed_at?: string | null
          part_documents?: string[]
          passed_at?: string | null
          passed_documents?: string[]
          passed_holders?: NonNullable<Json>
          passed_to?: string | null
          school_id: string
          staff_id: string
        }
        Update: {
          chosen_at?: string | null
          chosen_by?: string | null
          chosen_id?: string | null
          followed_at?: string | null
          part_documents?: string[]
          passed_at?: string | null
          passed_documents?: string[]
          passed_holders?: NonNullable<Json>
          passed_to?: string | null
          school_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "leaver_files_chosen_id_school_id_fkey"
            columns: ["chosen_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "leaver_files_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "leaver_files_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      notice_plan_changes: {
        Row: {
          applied_at: string
          applied_by: string
          assignment_ids: string[]
          changed_at: string
          ended: Json
          from_on: string
          id: string
          kind: string
          last_change: string
          leaver_id: string
          lesson_id: string | null
          made_lessons: string[]
          post_id: string | null
          school_id: string
          section_id: string | null
          staff_id: string
          teaching_group_id: string | null
          to_period_id: string | null
          to_weekday: number | null
          whole_lessons: string[]
        }
        Insert: {
          applied_at?: string
          applied_by: string
          assignment_ids?: string[]
          changed_at?: string
          ended?: Json
          from_on: string
          id?: string
          kind: string
          last_change?: string
          leaver_id: string
          lesson_id?: string | null
          made_lessons?: string[]
          post_id?: string | null
          school_id: string
          section_id?: string | null
          staff_id: string
          teaching_group_id?: string | null
          to_period_id?: string | null
          to_weekday?: number | null
          whole_lessons?: string[]
        }
        Update: {
          applied_at?: string
          applied_by?: string
          assignment_ids?: string[]
          changed_at?: string
          ended?: Json
          from_on?: string
          id?: string
          kind?: string
          last_change?: string
          leaver_id?: string
          lesson_id?: string | null
          made_lessons?: string[]
          post_id?: string | null
          school_id?: string
          section_id?: string | null
          staff_id?: string
          teaching_group_id?: string | null
          to_period_id?: string | null
          to_weekday?: number | null
          whole_lessons?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "notice_plan_changes_applied_by_school_id_fkey"
            columns: ["applied_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_plan_changes_leaver_id_school_id_fkey"
            columns: ["leaver_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_plan_changes_lesson_id_school_id_fkey"
            columns: ["lesson_id", "school_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_plan_changes_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_plan_changes_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_plan_changes_teaching_group_id_school_id_fkey"
            columns: ["teaching_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_plan_changes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      notice_recipients: {
        Row: {
          done_at: string | null
          done_by: string | null
          id: string
          notice_id: string
          on_rahat: boolean
          replied_at: string | null
          replied_by: string | null
          reply_text: string | null
          school_id: string
          staff_id: string | null
          student_id: string | null
        }
        Insert: {
          done_at?: string | null
          done_by?: string | null
          id?: string
          notice_id: string
          on_rahat: boolean
          replied_at?: string | null
          replied_by?: string | null
          reply_text?: string | null
          school_id: string
          staff_id?: string | null
          student_id?: string | null
        }
        Update: {
          done_at?: string | null
          done_by?: string | null
          id?: string
          notice_id?: string
          on_rahat?: boolean
          replied_at?: string | null
          replied_by?: string | null
          reply_text?: string | null
          school_id?: string
          staff_id?: string | null
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notice_recipients_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_recipients_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notice_recipients_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notice_recipients_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      notices: {
        Row: {
          asks_reply: boolean
          audience: string
          audience_label: string
          body: string
          class_level_ids: string[] | null
          closed_at: string | null
          closed_by_name: string | null
          closed_by_user_id: string | null
          department_id: string | null
          due_on: string | null
          id: string
          lead_days: number | null
          level: string
          level_by: string
          level_confidence: number | null
          level_decided_at: string
          level_fell_back: boolean
          level_model: string | null
          no_sign_in_count: number
          recipient_count: number
          reminded_at: string | null
          request_key: string
          school_id: string
          section_id: string | null
          sender_name: string
          sender_staff_id: string | null
          sender_urgent: boolean
          sender_user_id: string | null
          sent_at: string
          sent_on: string
          student_group_id: string | null
          student_id: string | null
          subject_id: string | null
          teaching_group_id: string | null
          title: string
          withdrawn_at: string | null
          withdrawn_by_name: string | null
          withdrawn_by_user_id: string | null
        }
        Insert: {
          asks_reply?: boolean
          audience: string
          audience_label: string
          body?: string
          class_level_ids?: string[] | null
          closed_at?: string | null
          closed_by_name?: string | null
          closed_by_user_id?: string | null
          department_id?: string | null
          due_on?: string | null
          id?: string
          lead_days?: number | null
          level: string
          level_by?: string
          level_confidence?: number | null
          level_decided_at?: string
          level_fell_back?: boolean
          level_model?: string | null
          no_sign_in_count?: number
          recipient_count: number
          reminded_at?: string | null
          request_key: string
          school_id: string
          section_id?: string | null
          sender_name: string
          sender_staff_id?: string | null
          sender_urgent?: boolean
          sender_user_id?: string | null
          sent_at?: string
          sent_on?: string
          student_group_id?: string | null
          student_id?: string | null
          subject_id?: string | null
          teaching_group_id?: string | null
          title: string
          withdrawn_at?: string | null
          withdrawn_by_name?: string | null
          withdrawn_by_user_id?: string | null
        }
        Update: {
          asks_reply?: boolean
          audience?: string
          audience_label?: string
          body?: string
          class_level_ids?: string[] | null
          closed_at?: string | null
          closed_by_name?: string | null
          closed_by_user_id?: string | null
          department_id?: string | null
          due_on?: string | null
          id?: string
          lead_days?: number | null
          level?: string
          level_by?: string
          level_confidence?: number | null
          level_decided_at?: string
          level_fell_back?: boolean
          level_model?: string | null
          no_sign_in_count?: number
          recipient_count?: number
          reminded_at?: string | null
          request_key?: string
          school_id?: string
          section_id?: string | null
          sender_name?: string
          sender_staff_id?: string | null
          sender_urgent?: boolean
          sender_user_id?: string | null
          sent_at?: string
          sent_on?: string
          student_group_id?: string | null
          student_id?: string | null
          subject_id?: string | null
          teaching_group_id?: string | null
          title?: string
          withdrawn_at?: string | null
          withdrawn_by_name?: string | null
          withdrawn_by_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "notices_department_fkey"
            columns: ["department_id", "school_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notices_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notices_sender_staff_id_school_id_fkey"
            columns: ["sender_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notices_student_group_fkey"
            columns: ["student_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notices_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notices_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "notices_teaching_group_id_school_id_fkey"
            columns: ["teaching_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      onboarding_cases: {
        Row: {
          added_at: string
          added_by: string | null
          id: string
          school_id: string
        }
        Insert: {
          added_at?: string
          added_by?: string | null
          id?: string
          school_id: string
        }
        Update: {
          added_at?: string
          added_by?: string | null
          id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "onboarding_cases_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: true
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      pattern_tellings: {
        Row: {
          attendance_ids: string[]
          card_id: string | null
          class_teacher_user_id: string | null
          decided_at: string | null
          id: string
          key: string
          kind: string
          made_at: string
          mark_ids: string[]
          pattern_id: string | null
          route: string
          school_id: string
          section_label: string | null
          sent_as: string | null
          sent_at: string | null
          sent_by: string | null
          sent_by_name: string | null
          state: string
          student_id: string
          words: string
          wrong_at: string | null
          wrong_by: string | null
        }
        Insert: {
          attendance_ids?: string[]
          card_id?: string | null
          class_teacher_user_id?: string | null
          decided_at?: string | null
          id?: string
          key: string
          kind: string
          made_at?: string
          mark_ids?: string[]
          pattern_id?: string | null
          route: string
          school_id: string
          section_label?: string | null
          sent_as?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_by_name?: string | null
          state: string
          student_id: string
          words: string
          wrong_at?: string | null
          wrong_by?: string | null
        }
        Update: {
          attendance_ids?: string[]
          card_id?: string | null
          class_teacher_user_id?: string | null
          decided_at?: string | null
          id?: string
          key?: string
          kind?: string
          made_at?: string
          mark_ids?: string[]
          pattern_id?: string | null
          route?: string
          school_id?: string
          section_label?: string | null
          sent_as?: string | null
          sent_at?: string | null
          sent_by?: string | null
          sent_by_name?: string | null
          state?: string
          student_id?: string
          words?: string
          wrong_at?: string | null
          wrong_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pattern_tellings_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "pattern_tellings_pattern_id_school_id_fkey"
            columns: ["pattern_id", "school_id"]
            isOneToOne: false
            referencedRelation: "child_patterns"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "pattern_tellings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pattern_tellings_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      pay_batches: {
        Row: {
          file_name: string | null
          file_sha256: string | null
          id: string
          layout: Json | null
          month: string
          recorded_at: string
          recorded_by: string
          saved: number
          school_id: string
          source: string
          unchanged: number
        }
        Insert: {
          file_name?: string | null
          file_sha256?: string | null
          id?: string
          layout?: Json | null
          month: string
          recorded_at?: string
          recorded_by: string
          saved: number
          school_id: string
          source: string
          unchanged: number
        }
        Update: {
          file_name?: string | null
          file_sha256?: string | null
          id?: string
          layout?: Json | null
          month?: string
          recorded_at?: string
          recorded_by?: string
          saved?: number
          school_id?: string
          source?: string
          unchanged?: number
        }
        Relationships: [
          {
            foreignKeyName: "pay_batches_recorded_by_school_id_fkey"
            columns: ["recorded_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "pay_batches_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      payslips: {
        Row: {
          adds_up: boolean | null
          batch_id: string
          created_at: string
          deductions: number | null
          gross: number | null
          id: string
          lines: NonNullable<Json>
          month: string
          net: number | null
          paid_on: string | null
          school_id: string
          sheet_code: string | null
          sheet_name: string | null
          staff_id: string
          version: number
        }
        Insert: {
          adds_up?: never
          batch_id: string
          created_at?: string
          deductions?: number | null
          gross?: number | null
          id?: string
          lines?: NonNullable<Json>
          month: string
          net?: number | null
          paid_on?: string | null
          school_id: string
          sheet_code?: string | null
          sheet_name?: string | null
          staff_id: string
          version: number
        }
        Update: {
          adds_up?: never
          batch_id?: string
          created_at?: string
          deductions?: number | null
          gross?: number | null
          id?: string
          lines?: NonNullable<Json>
          month?: string
          net?: number | null
          paid_on?: string | null
          school_id?: string
          sheet_code?: string | null
          sheet_name?: string | null
          staff_id?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "payslips_batch_id_school_id_month_fkey"
            columns: ["batch_id", "school_id", "month"]
            isOneToOne: false
            referencedRelation: "pay_batches"
            referencedColumns: ["id", "school_id", "month"]
          },
          {
            foreignKeyName: "payslips_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payslips_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      person_state: {
        Row: {
          created_at: string
          hides_school_news: boolean
          last_seen_at: string
          new_since: string | null
          school_id: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          hides_school_news?: boolean
          last_seen_at?: string
          new_since?: string | null
          school_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          created_at?: string
          hides_school_news?: boolean
          last_seen_at?: string
          new_since?: string | null
          school_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "person_state_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      personal_memory: {
        Row: {
          about_on: string
          application_id: string | null
          body: string
          chain_id: string
          copy_at: string | null
          copy_document_id: string | null
          copy_memory_ids: string[]
          copy_state: string
          done_at: string | null
          due_on: string | null
          id: string
          kind: string
          noted_at: string
          owner_user_id: string
          replaced_at: string | null
          replaces_id: string | null
          request_key: string
          school_id: string
          section_id: string | null
          side: string
          source: string
          source_place: string | null
          staff_id: string | null
          student_id: string | null
          until_on: string | null
        }
        Insert: {
          about_on: string
          application_id?: string | null
          body: string
          chain_id: string
          copy_at?: string | null
          copy_document_id?: string | null
          copy_memory_ids?: string[]
          copy_state?: string
          done_at?: string | null
          due_on?: string | null
          id?: string
          kind: string
          noted_at?: string
          owner_user_id: string
          replaced_at?: string | null
          replaces_id?: string | null
          request_key: string
          school_id: string
          section_id?: string | null
          side: string
          source?: string
          source_place?: string | null
          staff_id?: string | null
          student_id?: string | null
          until_on?: string | null
        }
        Update: {
          about_on?: string
          application_id?: string | null
          body?: string
          chain_id?: string
          copy_at?: string | null
          copy_document_id?: string | null
          copy_memory_ids?: string[]
          copy_state?: string
          done_at?: string | null
          due_on?: string | null
          id?: string
          kind?: string
          noted_at?: string
          owner_user_id?: string
          replaced_at?: string | null
          replaces_id?: string | null
          request_key?: string
          school_id?: string
          section_id?: string | null
          side?: string
          source?: string
          source_place?: string | null
          staff_id?: string | null
          student_id?: string | null
          until_on?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "personal_memory_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "personal_memory_replaces_id_fkey"
            columns: ["replaces_id"]
            isOneToOne: true
            referencedRelation: "personal_memory"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_memory_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "personal_memory_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "personal_memory_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "personal_memory_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      progress_cards: {
        Row: {
          areas: Json
          changed_at: string | null
          id: string
          school_id: string
          section_id: string
          shared_at: string | null
          shared_by: string | null
          student_id: string
          term_id: string
          writer_name: string
          writer_staff_id: string | null
          writer_user_id: string | null
          written_at: string
        }
        Insert: {
          areas?: Json
          changed_at?: string | null
          id?: string
          school_id: string
          section_id: string
          shared_at?: string | null
          shared_by?: string | null
          student_id: string
          term_id: string
          writer_name: string
          writer_staff_id?: string | null
          writer_user_id?: string | null
          written_at?: string
        }
        Update: {
          areas?: Json
          changed_at?: string | null
          id?: string
          school_id?: string
          section_id?: string
          shared_at?: string | null
          shared_by?: string | null
          student_id?: string
          term_id?: string
          writer_name?: string
          writer_staff_id?: string | null
          writer_user_id?: string | null
          written_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "progress_cards_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "progress_cards_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "progress_cards_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "progress_cards_term_id_school_id_fkey"
            columns: ["term_id", "school_id"]
            isOneToOne: false
            referencedRelation: "session_terms"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "progress_cards_writer_staff_id_school_id_fkey"
            columns: ["writer_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_away_switches: {
        Row: {
          changed_at: string
          on_since: string | null
          school_id: string
          user_id: string
        }
        Insert: {
          changed_at?: string
          on_since?: string | null
          school_id: string
          user_id: string
        }
        Update: {
          changed_at?: string
          on_since?: string | null
          school_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_away_switches_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      rahat_cards: {
        Row: {
          cannot_undo: boolean
          chat_id: string | null
          created_at: string
          decided_at: string | null
          done_at: string | null
          edited: boolean
          expires_at: string
          final: Json | null
          id: string
          outcome: string | null
          outcome_reason: string | null
          proposal: NonNullable<Json>
          run_id: string | null
          school_id: string
          side: string
          status: string
          title: string
          tool: string
          user_id: string
        }
        Insert: {
          cannot_undo?: boolean
          chat_id?: string | null
          created_at?: string
          decided_at?: string | null
          done_at?: string | null
          edited?: boolean
          expires_at?: string
          final?: Json | null
          id?: string
          outcome?: string | null
          outcome_reason?: string | null
          proposal: NonNullable<Json>
          run_id?: string | null
          school_id: string
          side: string
          status?: string
          title: string
          tool: string
          user_id: string
        }
        Update: {
          cannot_undo?: boolean
          chat_id?: string | null
          created_at?: string
          decided_at?: string | null
          done_at?: string | null
          edited?: boolean
          expires_at?: string
          final?: Json | null
          id?: string
          outcome?: string | null
          outcome_reason?: string | null
          proposal?: NonNullable<Json>
          run_id?: string | null
          school_id?: string
          side?: string
          status?: string
          title?: string
          tool?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_cards_chat_id_school_id_fkey"
            columns: ["chat_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_chats"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_cards_run_id_school_id_fkey"
            columns: ["run_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_runs"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_cards_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      rahat_chats: {
        Row: {
          id: string
          last_message_at: string
          model: string | null
          school_id: string
          side: string
          started_at: string
          started_place: string | null
          title: string
          user_id: string
        }
        Insert: {
          id?: string
          last_message_at?: string
          model?: string | null
          school_id: string
          side: string
          started_at?: string
          started_place?: string | null
          title: string
          user_id: string
        }
        Update: {
          id?: string
          last_message_at?: string
          model?: string | null
          school_id?: string
          side?: string
          started_at?: string
          started_place?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_chats_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      rahat_messages: {
        Row: {
          author: string
          body: string
          chat_id: string
          id: string
          n: number
          parts: NonNullable<Json>
          run_id: string | null
          school_id: string
          sent_at: string
        }
        Insert: {
          author: string
          body: string
          chat_id: string
          id?: string
          n: number
          parts?: NonNullable<Json>
          run_id?: string | null
          school_id: string
          sent_at?: string
        }
        Update: {
          author?: string
          body?: string
          chat_id?: string
          id?: string
          n?: number
          parts?: NonNullable<Json>
          run_id?: string | null
          school_id?: string
          sent_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_messages_chat_id_school_id_fkey"
            columns: ["chat_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_chats"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_messages_run_id_school_id_fkey"
            columns: ["run_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_runs"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_modules: {
        Row: {
          added_at: string
          key: string
          name: string
          what_it_does: string
        }
        Insert: {
          added_at?: string
          key: string
          name: string
          what_it_does: string
        }
        Update: {
          added_at?: string
          key?: string
          name?: string
          what_it_does?: string
        }
        Relationships: []
      }
      rahat_promise_reads: {
        Row: {
          decided_at: string | null
          from_chain: string
          from_table: string
          from_version: string
          id: string
          model: string
          outcome: string
          owner_user_id: string
          promise_chain: string
          read_at: string
          school_id: string
        }
        Insert: {
          decided_at?: string | null
          from_chain: string
          from_table: string
          from_version: string
          id?: string
          model: string
          outcome?: string
          owner_user_id: string
          promise_chain: string
          read_at?: string
          school_id: string
        }
        Update: {
          decided_at?: string | null
          from_chain?: string
          from_table?: string
          from_version?: string
          id?: string
          model?: string
          outcome?: string
          owner_user_id?: string
          promise_chain?: string
          read_at?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_promise_reads_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      rahat_remembered_sign_ins: {
        Row: {
          ends_at: string
          seen_at: string
          session_id: string
          signed_in_at: string
          user_id: string
        }
        Insert: {
          ends_at: string
          seen_at?: string
          session_id: string
          signed_in_at: string
          user_id: string
        }
        Update: {
          ends_at?: string
          seen_at?: string
          session_id?: string
          signed_in_at?: string
          user_id?: string
        }
        Relationships: []
      }
      rahat_reminders: {
        Row: {
          card_id: string | null
          changed_at: string
          created_at: string
          done_at: string | null
          due_at: string | null
          first_at: string
          id: string
          repeats: string | null
          request_key: string
          school_id: string
          stopped_at: string | null
          student_id: string | null
          user_id: string
          words: string
        }
        Insert: {
          card_id?: string | null
          changed_at?: string
          created_at?: string
          done_at?: string | null
          due_at?: string | null
          first_at: string
          id?: string
          repeats?: string | null
          request_key: string
          school_id: string
          stopped_at?: string | null
          student_id?: string | null
          user_id: string
          words: string
        }
        Update: {
          card_id?: string | null
          changed_at?: string
          created_at?: string
          done_at?: string | null
          due_at?: string | null
          first_at?: string
          id?: string
          repeats?: string | null
          request_key?: string
          school_id?: string
          stopped_at?: string | null
          student_id?: string | null
          user_id?: string
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_reminders_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_reminders_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rahat_reminders_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_runs: {
        Row: {
          cache_read_tokens: number
          cache_write_tokens: number
          chat_id: string | null
          cost_usd: number
          effort: string | null
          ended_at: string | null
          first_text_at: string | null
          followed_skill: boolean
          id: string
          input_tokens: number
          kind: string | null
          model: string | null
          outcome: string | null
          output_tokens: number
          provider: string | null
          reason: string | null
          request_key: string
          routed_by: string
          scheduled_task_id: string | null
          school_id: string
          side: string
          skill_version_id: string | null
          started_at: string
          started_by: string
          step_count: number
          user_id: string | null
        }
        Insert: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          chat_id?: string | null
          cost_usd?: number
          effort?: string | null
          ended_at?: string | null
          first_text_at?: string | null
          followed_skill?: boolean
          id?: string
          input_tokens?: number
          kind?: string | null
          model?: string | null
          outcome?: string | null
          output_tokens?: number
          provider?: string | null
          reason?: string | null
          request_key: string
          routed_by: string
          scheduled_task_id?: string | null
          school_id: string
          side: string
          skill_version_id?: string | null
          started_at?: string
          started_by: string
          step_count?: number
          user_id?: string | null
        }
        Update: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          chat_id?: string | null
          cost_usd?: number
          effort?: string | null
          ended_at?: string | null
          first_text_at?: string | null
          followed_skill?: boolean
          id?: string
          input_tokens?: number
          kind?: string | null
          model?: string | null
          outcome?: string | null
          output_tokens?: number
          provider?: string | null
          reason?: string | null
          request_key?: string
          routed_by?: string
          scheduled_task_id?: string | null
          school_id?: string
          side?: string
          skill_version_id?: string | null
          started_at?: string
          started_by?: string
          step_count?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rahat_runs_chat_id_school_id_fkey"
            columns: ["chat_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_chats"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_runs_scheduled_task_id_school_id_fkey"
            columns: ["scheduled_task_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_scheduled_tasks"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_runs_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rahat_runs_skill_version_id_school_id_fkey"
            columns: ["skill_version_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_skill_versions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_scheduled_tasks: {
        Row: {
          at_time: string
          card_id: string | null
          created_at: string
          id: string
          last_run_at: string | null
          last_run_id: string | null
          next_run_at: string | null
          on_date: string | null
          school_id: string
          side: string
          skill_id: string | null
          stopped_at: string | null
          title: string
          user_id: string
          weekdays: number[]
          words: string
        }
        Insert: {
          at_time: string
          card_id?: string | null
          created_at?: string
          id?: string
          last_run_at?: string | null
          last_run_id?: string | null
          next_run_at?: string | null
          on_date?: string | null
          school_id: string
          side: string
          skill_id?: string | null
          stopped_at?: string | null
          title: string
          user_id: string
          weekdays?: number[]
          words: string
        }
        Update: {
          at_time?: string
          card_id?: string | null
          created_at?: string
          id?: string
          last_run_at?: string | null
          last_run_id?: string | null
          next_run_at?: string | null
          on_date?: string | null
          school_id?: string
          side?: string
          skill_id?: string | null
          stopped_at?: string | null
          title?: string
          user_id?: string
          weekdays?: number[]
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_scheduled_tasks_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_scheduled_tasks_last_run_id_school_id_fkey"
            columns: ["last_run_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_runs"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_scheduled_tasks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rahat_scheduled_tasks_skill_id_school_id_fkey"
            columns: ["skill_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_skills"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_skill_offers: {
        Row: {
          card_id: string | null
          created_at: string
          days: number
          declined_until: string | null
          id: string
          kept_at: string | null
          key: string
          offered_at: string | null
          out_of: number
          school_id: string
          seen_on: string
          steady_since: string
          tools: string[]
          user_id: string
          weekday: number | null
        }
        Insert: {
          card_id?: string | null
          created_at?: string
          days: number
          declined_until?: string | null
          id?: string
          kept_at?: string | null
          key: string
          offered_at?: string | null
          out_of: number
          school_id: string
          seen_on: string
          steady_since: string
          tools: string[]
          user_id: string
          weekday?: number | null
        }
        Update: {
          card_id?: string | null
          created_at?: string
          days?: number
          declined_until?: string | null
          id?: string
          kept_at?: string | null
          key?: string
          offered_at?: string | null
          out_of?: number
          school_id?: string
          seen_on?: string
          steady_since?: string
          tools?: string[]
          user_id?: string
          weekday?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "rahat_skill_offers_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_skill_offers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      rahat_skill_versions: {
        Row: {
          id: string
          n: number
          school_id: string
          skill_id: string
          steps: string
          written_at: string
          written_by: string | null
        }
        Insert: {
          id?: string
          n: number
          school_id: string
          skill_id: string
          steps: string
          written_at?: string
          written_by?: string | null
        }
        Update: {
          id?: string
          n?: number
          school_id?: string
          skill_id?: string
          steps?: string
          written_at?: string
          written_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rahat_skill_versions_skill_id_school_id_fkey"
            columns: ["skill_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_skills"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_skills: {
        Row: {
          created_at: string
          current_version: number
          decided_at: string | null
          decided_by: string | null
          id: string
          name: string
          origin: string
          owner_user_id: string | null
          proposed_by: string | null
          rulebook_id: string | null
          school_id: string
          scope: string
          side: string
          status: string
          stopped_at: string | null
        }
        Insert: {
          created_at?: string
          current_version?: number
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          name: string
          origin: string
          owner_user_id?: string | null
          proposed_by?: string | null
          rulebook_id?: string | null
          school_id: string
          scope: string
          side?: string
          status: string
          stopped_at?: string | null
        }
        Update: {
          created_at?: string
          current_version?: number
          decided_at?: string | null
          decided_by?: string | null
          id?: string
          name?: string
          origin?: string
          owner_user_id?: string | null
          proposed_by?: string | null
          rulebook_id?: string | null
          school_id?: string
          scope?: string
          side?: string
          status?: string
          stopped_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "rahat_skills_rulebook_fkey"
            columns: ["rulebook_id", "school_id"]
            isOneToOne: false
            referencedRelation: "school_rulebook"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_skills_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      rahat_steps: {
        Row: {
          after_state: Json | null
          before_state: Json | null
          cannot_undo: boolean
          card_id: string | null
          does: string
          done_at: string
          id: string
          input: NonNullable<Json>
          n: number
          result: string | null
          run_id: string
          school_id: string
          summary: string | null
          tool: string
          undo_at: string | null
          undo_outcome: string | null
          undo_with: Json | null
        }
        Insert: {
          after_state?: Json | null
          before_state?: Json | null
          cannot_undo?: boolean
          card_id?: string | null
          does: string
          done_at?: string
          id?: string
          input?: NonNullable<Json>
          n: number
          result?: string | null
          run_id: string
          school_id: string
          summary?: string | null
          tool: string
          undo_at?: string | null
          undo_outcome?: string | null
          undo_with?: Json | null
        }
        Update: {
          after_state?: Json | null
          before_state?: Json | null
          cannot_undo?: boolean
          card_id?: string | null
          does?: string
          done_at?: string
          id?: string
          input?: NonNullable<Json>
          n?: number
          result?: string | null
          run_id?: string
          school_id?: string
          summary?: string | null
          tool?: string
          undo_at?: string | null
          undo_outcome?: string | null
          undo_with?: Json | null
        }
        Relationships: [
          {
            foreignKeyName: "rahat_steps_card_id_school_id_fkey"
            columns: ["card_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_cards"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "rahat_steps_run_id_school_id_fkey"
            columns: ["run_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_runs"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_team_members: {
        Row: {
          added_at: string
          ended_at: string | null
          full_name: string
          user_id: string
        }
        Insert: {
          added_at?: string
          ended_at?: string | null
          full_name: string
          user_id: string
        }
        Update: {
          added_at?: string
          ended_at?: string | null
          full_name?: string
          user_id?: string
        }
        Relationships: []
      }
      rahat_update_thanks: {
        Row: {
          group_id: string
          linked_at: string
          linked_by: string | null
          school_id: string
          update_id: string
        }
        Insert: {
          group_id: string
          linked_at?: string
          linked_by?: string | null
          school_id: string
          update_id: string
        }
        Update: {
          group_id?: string
          linked_at?: string
          linked_by?: string | null
          school_id?: string
          update_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_update_thanks_group_id_fkey"
            columns: ["group_id"]
            isOneToOne: false
            referencedRelation: "feedback_groups"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rahat_update_thanks_update_id_school_id_fkey"
            columns: ["update_id", "school_id"]
            isOneToOne: false
            referencedRelation: "rahat_updates"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rahat_updates: {
        Row: {
          for_whom: string
          id: string
          release: string
          release_key: string
          released_at: string
          released_by: string | null
          school_id: string
          title: string
          words: string
        }
        Insert: {
          for_whom?: string
          id?: string
          release: string
          release_key: string
          released_at?: string
          released_by?: string | null
          school_id: string
          title: string
          words: string
        }
        Update: {
          for_whom?: string
          id?: string
          release?: string
          release_key?: string
          released_at?: string
          released_by?: string | null
          school_id?: string
          title?: string
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "rahat_updates_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      recheck_cards: {
        Row: {
          answered_at: string | null
          answered_by: string | null
          change_kind: string
          closed_at: string | null
          flow: string
          id: string
          on_date: string
          raised_at: string
          school_id: string
          state: string
          step: string
          substitution_id: string | null
        }
        Insert: {
          answered_at?: string | null
          answered_by?: string | null
          change_kind: string
          closed_at?: string | null
          flow: string
          id?: string
          on_date: string
          raised_at?: string
          school_id: string
          state?: string
          step: string
          substitution_id?: string | null
        }
        Update: {
          answered_at?: string | null
          answered_by?: string | null
          change_kind?: string
          closed_at?: string | null
          flow?: string
          id?: string
          on_date?: string
          raised_at?: string
          school_id?: string
          state?: string
          step?: string
          substitution_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "recheck_cards_answered_by_school_id_fkey"
            columns: ["answered_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "recheck_cards_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "recheck_cards_substitution_id_school_id_fkey"
            columns: ["substitution_id", "school_id"]
            isOneToOne: false
            referencedRelation: "substitutions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      record_notes: {
        Row: {
          about_on: string
          application_id: string | null
          body: string
          chain_id: string
          copy_at: string | null
          copy_document_id: string | null
          copy_memory_ids: string[]
          copy_state: string
          id: string
          noted_at: string
          replaced_at: string | null
          replaces_id: string | null
          request_key: string
          school_id: string
          source: string
          source_place: string | null
          student_id: string | null
          until_on: string | null
          writer_name: string
          writer_staff_id: string | null
          writer_user_id: string | null
        }
        Insert: {
          about_on: string
          application_id?: string | null
          body: string
          chain_id: string
          copy_at?: string | null
          copy_document_id?: string | null
          copy_memory_ids?: string[]
          copy_state?: string
          id?: string
          noted_at?: string
          replaced_at?: string | null
          replaces_id?: string | null
          request_key: string
          school_id: string
          source?: string
          source_place?: string | null
          student_id?: string | null
          until_on?: string | null
          writer_name: string
          writer_staff_id?: string | null
          writer_user_id?: string | null
        }
        Update: {
          about_on?: string
          application_id?: string | null
          body?: string
          chain_id?: string
          copy_at?: string | null
          copy_document_id?: string | null
          copy_memory_ids?: string[]
          copy_state?: string
          id?: string
          noted_at?: string
          replaced_at?: string | null
          replaces_id?: string | null
          request_key?: string
          school_id?: string
          source?: string
          source_place?: string | null
          student_id?: string | null
          until_on?: string | null
          writer_name?: string
          writer_staff_id?: string | null
          writer_user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "record_notes_application_id_school_id_fkey"
            columns: ["application_id", "school_id"]
            isOneToOne: false
            referencedRelation: "admission_applications"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "record_notes_replaces_id_fkey"
            columns: ["replaces_id"]
            isOneToOne: true
            referencedRelation: "record_notes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_notes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "record_notes_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "record_notes_writer_staff_id_school_id_fkey"
            columns: ["writer_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      register_named_teachers: {
        Row: {
          day: string
          id: string
          named_at: string
          named_by: string
          school_id: string
          section_id: string
          staff_id: string
        }
        Insert: {
          day: string
          id?: string
          named_at?: string
          named_by: string
          school_id: string
          section_id: string
          staff_id: string
        }
        Update: {
          day?: string
          id?: string
          named_at?: string
          named_by?: string
          school_id?: string
          section_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "register_named_teachers_named_by_school_id_fkey"
            columns: ["named_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "register_named_teachers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "register_named_teachers_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "register_named_teachers_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      remarks: {
        Row: {
          body: string
          changed_at: string | null
          id: string
          request_key: string
          school_id: string
          shared_at: string | null
          shared_by: string | null
          student_id: string
          subject_id: string | null
          writer_name: string
          writer_staff_id: string | null
          writer_user_id: string | null
          written_at: string
        }
        Insert: {
          body: string
          changed_at?: string | null
          id?: string
          request_key: string
          school_id: string
          shared_at?: string | null
          shared_by?: string | null
          student_id: string
          subject_id?: string | null
          writer_name: string
          writer_staff_id?: string | null
          writer_user_id?: string | null
          written_at?: string
        }
        Update: {
          body?: string
          changed_at?: string | null
          id?: string
          request_key?: string
          school_id?: string
          shared_at?: string | null
          shared_by?: string | null
          student_id?: string
          subject_id?: string | null
          writer_name?: string
          writer_staff_id?: string | null
          writer_user_id?: string | null
          written_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "remarks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "remarks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "remarks_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "remarks_writer_staff_id_school_id_fkey"
            columns: ["writer_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      report_card_entries: {
        Row: {
          body: string
          field: string
          id: string
          school_id: string
          student_id: string
          term_id: string
          written_at: string
          written_by: string | null
        }
        Insert: {
          body: string
          field: string
          id?: string
          school_id: string
          student_id: string
          term_id: string
          written_at?: string
          written_by?: string | null
        }
        Update: {
          body?: string
          field?: string
          id?: string
          school_id?: string
          student_id?: string
          term_id?: string
          written_at?: string
          written_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "report_card_entries_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_card_entries_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "report_card_entries_term_id_school_id_fkey"
            columns: ["term_id", "school_id"]
            isOneToOne: false
            referencedRelation: "session_terms"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      report_card_releases: {
        Row: {
          id: string
          released_at: string
          released_by: string | null
          school_id: string
          section_id: string
          term_id: string
        }
        Insert: {
          id?: string
          released_at?: string
          released_by?: string | null
          school_id: string
          section_id: string
          term_id: string
        }
        Update: {
          id?: string
          released_at?: string
          released_by?: string | null
          school_id?: string
          section_id?: string
          term_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_card_releases_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_card_releases_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "report_card_releases_term_id_school_id_fkey"
            columns: ["term_id", "school_id"]
            isOneToOne: false
            referencedRelation: "session_terms"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      report_card_requests: {
        Row: {
          id: string
          issued_document_id: string | null
          note: string | null
          replied_at: string | null
          replied_by: string | null
          reply: string | null
          school_id: string
          section_id: string
          sent_at: string
          sent_by: string | null
          status: string
          student_id: string
          term_id: string
        }
        Insert: {
          id?: string
          issued_document_id?: string | null
          note?: string | null
          replied_at?: string | null
          replied_by?: string | null
          reply?: string | null
          school_id: string
          section_id: string
          sent_at?: string
          sent_by?: string | null
          status: string
          student_id: string
          term_id: string
        }
        Update: {
          id?: string
          issued_document_id?: string | null
          note?: string | null
          replied_at?: string | null
          replied_by?: string | null
          reply?: string | null
          school_id?: string
          section_id?: string
          sent_at?: string
          sent_by?: string | null
          status?: string
          student_id?: string
          term_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "report_card_requests_issued_document_id_school_id_fkey"
            columns: ["issued_document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "report_card_requests_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "report_card_requests_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "report_card_requests_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "report_card_requests_term_id_school_id_fkey"
            columns: ["term_id", "school_id"]
            isOneToOne: false
            referencedRelation: "session_terms"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      request_escalations: {
        Row: {
          id: string
          late_from: string
          reached_as: string
          reached_at: string
          request_id: string
          school_days_late: number
          school_id: string
          staff_id: string | null
          step: number
        }
        Insert: {
          id?: string
          late_from: string
          reached_as: string
          reached_at?: string
          request_id: string
          school_days_late: number
          school_id: string
          staff_id?: string | null
          step: number
        }
        Update: {
          id?: string
          late_from?: string
          reached_as?: string
          reached_at?: string
          request_id?: string
          school_days_late?: number
          school_id?: string
          staff_id?: string | null
          step?: number
        }
        Relationships: [
          {
            foreignKeyName: "request_escalations_request_id_school_id_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_escalations_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_escalations_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      request_messages: {
        Row: {
          author_name: string | null
          author_staff_id: string | null
          author_user_id: string | null
          body: string
          choice: string | null
          drafted: boolean
          id: string
          line: string | null
          message_key: string | null
          request_id: string
          school_id: string
          sent_at: string
          side: string
        }
        Insert: {
          author_name?: string | null
          author_staff_id?: string | null
          author_user_id?: string | null
          body: string
          choice?: string | null
          drafted?: boolean
          id?: string
          line?: string | null
          message_key?: string | null
          request_id: string
          school_id: string
          sent_at?: string
          side: string
        }
        Update: {
          author_name?: string | null
          author_staff_id?: string | null
          author_user_id?: string | null
          body?: string
          choice?: string | null
          drafted?: boolean
          id?: string
          line?: string | null
          message_key?: string | null
          request_id?: string
          school_id?: string
          sent_at?: string
          side?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_messages_author_staff_id_school_id_fkey"
            columns: ["author_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_messages_request_id_school_id_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_messages_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      request_recipients: {
        Row: {
          accepted_at: string | null
          accepted_by: string | null
          claimed_at: string | null
          claimed_by: string | null
          current: boolean
          department_id: string | null
          first_reply_at: string | null
          handed_at: string | null
          id: string
          job_id: string | null
          kind: string
          label: string | null
          moved_at: string | null
          moved_reason: string | null
          name: string
          reached_at: string
          request_id: string
          school_id: string
          staff_id: string | null
          student_id: string | null
          via: string
          via_section_id: string | null
          via_teaching_group_id: string | null
        }
        Insert: {
          accepted_at?: string | null
          accepted_by?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          current?: boolean
          department_id?: string | null
          first_reply_at?: string | null
          handed_at?: string | null
          id?: string
          job_id?: string | null
          kind: string
          label?: string | null
          moved_at?: string | null
          moved_reason?: string | null
          name: string
          reached_at?: string
          request_id: string
          school_id: string
          staff_id?: string | null
          student_id?: string | null
          via: string
          via_section_id?: string | null
          via_teaching_group_id?: string | null
        }
        Update: {
          accepted_at?: string | null
          accepted_by?: string | null
          claimed_at?: string | null
          claimed_by?: string | null
          current?: boolean
          department_id?: string | null
          first_reply_at?: string | null
          handed_at?: string | null
          id?: string
          job_id?: string | null
          kind?: string
          label?: string | null
          moved_at?: string | null
          moved_reason?: string | null
          name?: string
          reached_at?: string
          request_id?: string
          school_id?: string
          staff_id?: string | null
          student_id?: string | null
          via?: string
          via_section_id?: string | null
          via_teaching_group_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "request_recipients_claimed_by_school_id_fkey"
            columns: ["claimed_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_department_fk"
            columns: ["department_id", "school_id"]
            isOneToOne: false
            referencedRelation: "departments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_job_fk"
            columns: ["job_id", "school_id"]
            isOneToOne: false
            referencedRelation: "department_jobs"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_request_id_school_id_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_recipients_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_via_section_id_school_id_fkey"
            columns: ["via_section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_recipients_via_teaching_group_id_school_id_fkey"
            columns: ["via_teaching_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      request_standing_answers: {
        Row: {
          answer: string
          answered_at: string
          audience: string
          author_name: string
          author_staff_id: string | null
          created_at: string
          id: string
          message_id: string
          not_what_asked_count: number
          question: string
          request_id: string
          reuse_count: number
          school_id: string
          section_id: string | null
          teaching_group_id: string | null
          until_at: string
        }
        Insert: {
          answer: string
          answered_at: string
          audience: string
          author_name: string
          author_staff_id?: string | null
          created_at?: string
          id?: string
          message_id: string
          not_what_asked_count?: number
          question: string
          request_id: string
          reuse_count?: number
          school_id: string
          section_id?: string | null
          teaching_group_id?: string | null
          until_at: string
        }
        Update: {
          answer?: string
          answered_at?: string
          audience?: string
          author_name?: string
          author_staff_id?: string | null
          created_at?: string
          id?: string
          message_id?: string
          not_what_asked_count?: number
          question?: string
          request_id?: string
          reuse_count?: number
          school_id?: string
          section_id?: string | null
          teaching_group_id?: string | null
          until_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "request_standing_answers_author_staff_id_school_id_fkey"
            columns: ["author_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_standing_answers_message_id_school_id_fkey"
            columns: ["message_id", "school_id"]
            isOneToOne: false
            referencedRelation: "request_messages"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_standing_answers_request_id_school_id_fkey"
            columns: ["request_id", "school_id"]
            isOneToOne: false
            referencedRelation: "requests"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_standing_answers_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "request_standing_answers_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "request_standing_answers_teaching_group_id_school_id_fkey"
            columns: ["teaching_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      requests: {
        Row: {
          about_on: string | null
          about_pay: boolean
          about_section_id: string | null
          about_student_id: string | null
          asker_kind: string
          asker_name: string
          asker_staff_id: string | null
          asker_student_id: string | null
          closed_at: string | null
          closed_by: string | null
          closed_side: string | null
          closes_by: string | null
          decline_reason: string | null
          decline_words: string | null
          expires_on: string
          id: string
          kind: string
          last_message_at: string
          last_message_side: string
          needed_by: string | null
          request_key: string
          school_id: string
          sent_at: string
          sent_by: string | null
          sent_on: string
          state: string
          title: string
        }
        Insert: {
          about_on?: string | null
          about_pay?: boolean
          about_section_id?: string | null
          about_student_id?: string | null
          asker_kind: string
          asker_name: string
          asker_staff_id?: string | null
          asker_student_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_side?: string | null
          closes_by?: string | null
          decline_reason?: string | null
          decline_words?: string | null
          expires_on: string
          id?: string
          kind: string
          last_message_at?: string
          last_message_side?: string
          needed_by?: string | null
          request_key: string
          school_id: string
          sent_at?: string
          sent_by?: string | null
          sent_on?: string
          state?: string
          title: string
        }
        Update: {
          about_on?: string | null
          about_pay?: boolean
          about_section_id?: string | null
          about_student_id?: string | null
          asker_kind?: string
          asker_name?: string
          asker_staff_id?: string | null
          asker_student_id?: string | null
          closed_at?: string | null
          closed_by?: string | null
          closed_side?: string | null
          closes_by?: string | null
          decline_reason?: string | null
          decline_words?: string | null
          expires_on?: string
          id?: string
          kind?: string
          last_message_at?: string
          last_message_side?: string
          needed_by?: string | null
          request_key?: string
          school_id?: string
          sent_at?: string
          sent_by?: string | null
          sent_on?: string
          state?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "requests_about_section_id_school_id_fkey"
            columns: ["about_section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "requests_about_student_id_school_id_fkey"
            columns: ["about_student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "requests_asker_staff_id_school_id_fkey"
            columns: ["asker_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "requests_asker_student_id_school_id_fkey"
            columns: ["asker_student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "requests_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      responsibility_assignments: {
        Row: {
          class_level_id: string | null
          class_level_ids: string[] | null
          code: string
          created_at: string
          department_ids: string[] | null
          id: string
          note: string | null
          school_id: string
          section_id: string | null
          staff_id: string
          student_group_id: string | null
          subject_id: string | null
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          class_level_id?: string | null
          class_level_ids?: string[] | null
          code: string
          created_at?: string
          department_ids?: string[] | null
          id?: string
          note?: string | null
          school_id: string
          section_id?: string | null
          staff_id: string
          student_group_id?: string | null
          subject_id?: string | null
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          class_level_id?: string | null
          class_level_ids?: string[] | null
          code?: string
          created_at?: string
          department_ids?: string[] | null
          id?: string
          note?: string | null
          school_id?: string
          section_id?: string | null
          staff_id?: string
          student_group_id?: string | null
          subject_id?: string | null
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "responsibility_assignments_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "responsibility_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "responsibility_assignments_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "responsibility_assignments_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "responsibility_assignments_student_group_fkey"
            columns: ["student_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "responsibility_assignments_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      rooms: {
        Row: {
          created_at: string
          id: string
          name: string
          school_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
          school_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "rooms_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      school_modules: {
        Row: {
          id: string
          module_key: string
          school_id: string
          switched_off_at: string | null
          switched_off_by: string | null
          switched_on_at: string
          switched_on_by: string | null
        }
        Insert: {
          id?: string
          module_key: string
          school_id: string
          switched_off_at?: string | null
          switched_off_by?: string | null
          switched_on_at?: string
          switched_on_by?: string | null
        }
        Update: {
          id?: string
          module_key?: string
          school_id?: string
          switched_off_at?: string | null
          switched_off_by?: string | null
          switched_on_at?: string
          switched_on_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_modules_module_key_fkey"
            columns: ["module_key"]
            isOneToOne: false
            referencedRelation: "rahat_modules"
            referencedColumns: ["key"]
          },
          {
            foreignKeyName: "school_modules_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      school_rulebook: {
        Row: {
          added_at: string
          applied_words: string
          changed_at: string | null
          changed_by: string | null
          for_code: string | null
          for_kind: string | null
          id: string
          place: string
          removed_at: string | null
          removed_by: string | null
          school_id: string
          words: string
        }
        Insert: {
          added_at?: string
          applied_words: string
          changed_at?: string | null
          changed_by?: string | null
          for_code?: string | null
          for_kind?: string | null
          id?: string
          place: string
          removed_at?: string | null
          removed_by?: string | null
          school_id: string
          words: string
        }
        Update: {
          added_at?: string
          applied_words?: string
          changed_at?: string | null
          changed_by?: string | null
          for_code?: string | null
          for_kind?: string | null
          id?: string
          place?: string
          removed_at?: string | null
          removed_by?: string | null
          school_id?: string
          words?: string
        }
        Relationships: [
          {
            foreignKeyName: "school_rulebook_for_kind_fkey"
            columns: ["for_kind", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_kinds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "school_rulebook_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      school_settings: {
        Row: {
          created_at: string
          id: string
          key: string
          school_id: string
          updated_at: string
          updated_by: string | null
          value: NonNullable<Json>
        }
        Insert: {
          created_at?: string
          id?: string
          key: string
          school_id: string
          updated_at?: string
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          school_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "school_settings_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_settings_updated_by_school_id_fkey"
            columns: ["updated_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      school_welcome_guides: {
        Row: {
          contacts: string
          first_day: string
          school_id: string
          timings: string
          uniform: string
          updated_at: string
          updated_by: string | null
        }
        Insert: {
          contacts?: string
          first_day?: string
          school_id: string
          timings?: string
          uniform?: string
          updated_at?: string
          updated_by?: string | null
        }
        Update: {
          contacts?: string
          first_day?: string
          school_id?: string
          timings?: string
          uniform?: string
          updated_at?: string
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "school_welcome_guides_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: true
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "school_welcome_guides_updated_by_fkey"
            columns: ["updated_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      schools: {
        Row: {
          affiliation_no: string | null
          academic_year_start_month: number | null
          board: string | null
          created_at: string
          current_session_id: string | null
          id: string
          name: string
          slug: string
          udise_code: string | null
          updated_at: string
        }
        Insert: {
          affiliation_no?: string | null
          academic_year_start_month?: number | null
          board?: string | null
          created_at?: string
          current_session_id?: string | null
          id?: string
          name: string
          slug: string
          udise_code?: string | null
          updated_at?: string
        }
        Update: {
          affiliation_no?: string | null
          academic_year_start_month?: number | null
          board?: string | null
          created_at?: string
          current_session_id?: string | null
          id?: string
          name?: string
          slug?: string
          udise_code?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "schools_current_session_fkey"
            columns: ["current_session_id", "id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      section_move_plans: {
        Row: {
          first_day: string
          from_section_id: string
          id: string
          last_refusal: string | null
          last_tried_at: string | null
          moved_from: string | null
          new_place_id: string | null
          place_id: string
          planned_at: string
          planned_by: string | null
          reason: string | null
          roll_no: string | null
          school_id: string
          settled_at: string | null
          status: string
          student_id: string
          to_section_id: string | null
          tries: number
        }
        ComputedFields: never
        Insert: {
          first_day: string
          from_section_id: string
          id?: string
          last_refusal?: string | null
          last_tried_at?: string | null
          moved_from?: string | null
          new_place_id?: string | null
          place_id: string
          planned_at?: string
          planned_by?: string | null
          reason?: string | null
          roll_no?: string | null
          school_id: string
          settled_at?: string | null
          status?: string
          student_id: string
          to_section_id?: string | null
          tries?: number
        }
        Update: {
          first_day?: string
          from_section_id?: string
          id?: string
          last_refusal?: string | null
          last_tried_at?: string | null
          moved_from?: string | null
          new_place_id?: string | null
          place_id?: string
          planned_at?: string
          planned_by?: string | null
          reason?: string | null
          roll_no?: string | null
          school_id?: string
          settled_at?: string | null
          status?: string
          student_id?: string
          to_section_id?: string | null
          tries?: number
        }
        Relationships: [
          {
            foreignKeyName: "section_move_plans_from_section_id_school_id_fkey"
            columns: ["from_section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_new_place_id_school_id_fkey"
            columns: ["new_place_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_roster"
            referencedColumns: ["enrollment_id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_new_place_id_school_id_fkey"
            columns: ["new_place_id", "school_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_place_id_school_id_fkey"
            columns: ["place_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_roster"
            referencedColumns: ["enrollment_id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_place_id_school_id_fkey"
            columns: ["place_id", "school_id"]
            isOneToOne: false
            referencedRelation: "enrollments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_planned_by_school_id_fkey"
            columns: ["planned_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "section_move_plans_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "section_move_plans_to_section_id_school_id_fkey"
            columns: ["to_section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      sections: {
        Row: {
          capacity: number | null
          class_level_id: string
          created_at: string
          id: string
          name: string | null
          school_id: string
          session_id: string
          updated_at: string
        }
        Insert: {
          capacity?: number | null
          class_level_id: string
          created_at?: string
          id?: string
          name?: string | null
          school_id: string
          session_id: string
          updated_at?: string
        }
        Update: {
          capacity?: number | null
          class_level_id?: string
          created_at?: string
          id?: string
          name?: string | null
          school_id?: string
          session_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "sections_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "sections_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "sections_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      session_terms: {
        Row: {
          created_at: string
          ends_on: string
          id: string
          name: string
          school_id: string
          session_id: string
          starts_on: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          ends_on: string
          id?: string
          name: string
          school_id: string
          session_id: string
          starts_on: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          ends_on?: string
          id?: string
          name?: string
          school_id?: string
          session_id?: string
          starts_on?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "session_terms_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "session_terms_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      signature_images: {
        Row: {
          file_id: string
          id: string
          saved_at: string
          school_id: string
          user_id: string
        }
        Insert: {
          file_id: string
          id?: string
          saved_at?: string
          school_id: string
          user_id: string
        }
        Update: {
          file_id?: string
          id?: string
          saved_at?: string
          school_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signature_images_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "signature_images_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      signed_copies: {
        Row: {
          completed_at: string | null
          id: string
          issue_id: string
          latest_file_id: string | null
          notice_id: string
          school_id: string
          signatures_needed: number
          started_at: string
          student_id: string
        }
        Insert: {
          completed_at?: string | null
          id?: string
          issue_id: string
          latest_file_id?: string | null
          notice_id: string
          school_id: string
          signatures_needed: number
          started_at?: string
          student_id: string
        }
        Update: {
          completed_at?: string | null
          id?: string
          issue_id?: string
          latest_file_id?: string | null
          notice_id?: string
          school_id?: string
          signatures_needed?: number
          started_at?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signed_copies_issue_id_school_id_fkey"
            columns: ["issue_id", "school_id"]
            isOneToOne: false
            referencedRelation: "issued_documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "signed_copies_latest_file_id_school_id_fkey"
            columns: ["latest_file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "signed_copies_notice_id_school_id_fkey"
            columns: ["notice_id", "school_id"]
            isOneToOne: false
            referencedRelation: "notices"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "signed_copies_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signed_copies_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      signing_codes: {
        Row: {
          code_hash: string
          copy_id: string | null
          copy_slot: number | null
          expires_at: string
          id: string
          school_id: string
          sent_at: string
          signer_id: string | null
          tries: number
          used_at: string | null
          user_id: string
        }
        Insert: {
          code_hash: string
          copy_id?: string | null
          copy_slot?: number | null
          expires_at: string
          id: string
          school_id: string
          sent_at?: string
          signer_id?: string | null
          tries?: number
          used_at?: string | null
          user_id: string
        }
        Update: {
          code_hash?: string
          copy_id?: string | null
          copy_slot?: number | null
          expires_at?: string
          id?: string
          school_id?: string
          sent_at?: string
          signer_id?: string | null
          tries?: number
          used_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "signing_codes_copy_id_school_id_fkey"
            columns: ["copy_id", "school_id"]
            isOneToOne: false
            referencedRelation: "signed_copies"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "signing_codes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "signing_codes_signer_id_school_id_fkey"
            columns: ["signer_id", "school_id"]
            isOneToOne: false
            referencedRelation: "document_signers"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      speech_uses: {
        Row: {
          cost_inr: number
          heard_at: string
          id: string
          model: string
          place: string | null
          provider: string
          school_id: string
          seconds: number
          side: string
          user_id: string | null
        }
        Insert: {
          cost_inr: number
          heard_at?: string
          id?: string
          model: string
          place?: string | null
          provider: string
          school_id: string
          seconds: number
          side: string
          user_id?: string | null
        }
        Update: {
          cost_inr?: number
          heard_at?: string
          id?: string
          model?: string
          place?: string | null
          provider?: string
          school_id?: string
          seconds?: number
          side?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "speech_uses_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      staff: {
        Row: {
          bus_user_id: string | null
          created_at: string
          designation_id: string | null
          email: string | null
          full_name: string | null
          held_since: string | null
          id: string
          joined_on: string | null
          kind_id: string | null
          left_on: string | null
          left_on_saved_on: string | null
          onboarded_at: string | null
          phone: string | null
          role: string
          school_id: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          bus_user_id?: string | null
          created_at?: string
          designation_id?: string | null
          email?: string | null
          full_name?: string | null
          held_since?: string | null
          id?: string
          joined_on?: string | null
          kind_id?: string | null
          left_on?: string | null
          left_on_saved_on?: string | null
          onboarded_at?: string | null
          phone?: string | null
          role: string
          school_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          bus_user_id?: string | null
          created_at?: string
          designation_id?: string | null
          email?: string | null
          full_name?: string | null
          held_since?: string | null
          id?: string
          joined_on?: string | null
          kind_id?: string | null
          left_on?: string | null
          left_on_saved_on?: string | null
          onboarded_at?: string | null
          phone?: string | null
          role?: string
          school_id?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_designation_school_fkey"
            columns: ["designation_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_designations"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_kind_school_fkey"
            columns: ["kind_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_kinds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_abilities: {
        Row: {
          class_level_ids: string[] | null
          code: string
          created_at: string
          created_by: string | null
          given: boolean
          id: string
          note: string | null
          school_id: string
          scope: string
          section_id: string | null
          staff_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          class_level_ids?: string[] | null
          code: string
          created_at?: string
          created_by?: string | null
          given: boolean
          id?: string
          note?: string | null
          school_id: string
          scope?: string
          section_id?: string | null
          staff_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          class_level_ids?: string[] | null
          code?: string
          created_at?: string
          created_by?: string | null
          given?: boolean
          id?: string
          note?: string | null
          school_id?: string
          scope?: string
          section_id?: string | null
          staff_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_abilities_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_abilities_section_id_school_id_fkey"
            columns: ["section_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_abilities_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      staff_absences: {
        Row: {
          created_at: string
          ends_on: string
          ends_on_was: string | null
          id: string
          period_ids: string[] | null
          reason: string | null
          reported_by: string
          request_key: string
          school_id: string
          shortened_at: string | null
          shortened_by: string | null
          source: string
          staff_id: string
          starts_on: string
          withdrawn_at: string | null
          withdrawn_by: string | null
        }
        Insert: {
          created_at?: string
          ends_on: string
          ends_on_was?: string | null
          id?: string
          period_ids?: string[] | null
          reason?: string | null
          reported_by: string
          request_key: string
          school_id: string
          shortened_at?: string | null
          shortened_by?: string | null
          source: string
          staff_id: string
          starts_on: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Update: {
          created_at?: string
          ends_on?: string
          ends_on_was?: string | null
          id?: string
          period_ids?: string[] | null
          reason?: string | null
          reported_by?: string
          request_key?: string
          school_id?: string
          shortened_at?: string | null
          shortened_by?: string | null
          source?: string
          staff_id?: string
          starts_on?: string
          withdrawn_at?: string | null
          withdrawn_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_absences_reported_by_school_id_fkey"
            columns: ["reported_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_absences_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_absences_shortened_by_fkey"
            columns: ["shortened_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_absences_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_absences_withdrawn_by_school_id_fkey"
            columns: ["withdrawn_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      staff_designations: {
        Row: {
          archived_at: string | null
          built_in_key: string | null
          created_at: string
          id: string
          kind_id: string | null
          name: string
          school_id: string
          sort_order: number
          updated_at: string
          usual_level_from: number | null
          usual_level_to: number | null
        }
        Insert: {
          archived_at?: string | null
          built_in_key?: string | null
          created_at?: string
          id?: string
          kind_id?: string | null
          name: string
          school_id: string
          sort_order?: number
          updated_at?: string
          usual_level_from?: number | null
          usual_level_to?: number | null
        }
        Update: {
          archived_at?: string | null
          built_in_key?: string | null
          created_at?: string
          id?: string
          kind_id?: string | null
          name?: string
          school_id?: string
          sort_order?: number
          updated_at?: string
          usual_level_from?: number | null
          usual_level_to?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_designations_kind_school_fkey"
            columns: ["kind_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_kinds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_designations_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_kind_proposals: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          decided_codes: string[] | null
          decision: string
          description: string
          id: string
          kind_id: string | null
          model: string | null
          name: string
          proposed_by: string | null
          proposed_codes: string[]
          reasons: NonNullable<Json>
          school_id: string
        }
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_codes?: string[] | null
          decision?: string
          description: string
          id?: string
          kind_id?: string | null
          model?: string | null
          name: string
          proposed_by?: string | null
          proposed_codes?: string[]
          reasons?: NonNullable<Json>
          school_id: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          decided_codes?: string[] | null
          decision?: string
          description?: string
          id?: string
          kind_id?: string | null
          model?: string | null
          name?: string
          proposed_by?: string | null
          proposed_codes?: string[]
          reasons?: NonNullable<Json>
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_kind_proposals_kind_id_school_id_fkey"
            columns: ["kind_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_kinds"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_kind_proposals_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_kinds: {
        Row: {
          approved_by: string | null
          base_role: string
          built_in_key: string | null
          codes: string[]
          created_at: string
          created_by: string | null
          description: string
          id: string
          name: string
          no_sign_in: boolean
          notice_days: number | null
          reach: string
          school_id: string
          status: string
          updated_at: string
          version: number
        }
        Insert: {
          approved_by?: string | null
          base_role?: string
          built_in_key?: string | null
          codes?: string[]
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          name: string
          no_sign_in?: boolean
          notice_days?: number | null
          reach?: string
          school_id: string
          status?: string
          updated_at?: string
          version?: number
        }
        Update: {
          approved_by?: string | null
          base_role?: string
          built_in_key?: string | null
          codes?: string[]
          created_at?: string
          created_by?: string | null
          description?: string
          id?: string
          name?: string
          no_sign_in?: boolean
          notice_days?: number | null
          reach?: string
          school_id?: string
          status?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "staff_kinds_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_leaves: {
        Row: {
          absence_id: string | null
          applied_at: string
          applied_by: string
          back_on: string | null
          decided_at: string | null
          decided_by: string | null
          decline_reason: string | null
          ended_at: string | null
          ended_by: string | null
          ends_on: string
          half: string | null
          id: string
          leave_type_id: string
          note: string | null
          reason: string | null
          request_key: string
          school_id: string
          source: string
          staff_id: string
          starts_on: string
          state: string
        }
        Insert: {
          absence_id?: string | null
          applied_at?: string
          applied_by: string
          back_on?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          ended_at?: string | null
          ended_by?: string | null
          ends_on: string
          half?: string | null
          id?: string
          leave_type_id: string
          note?: string | null
          reason?: string | null
          request_key: string
          school_id: string
          source: string
          staff_id: string
          starts_on: string
          state: string
        }
        Update: {
          absence_id?: string | null
          applied_at?: string
          applied_by?: string
          back_on?: string | null
          decided_at?: string | null
          decided_by?: string | null
          decline_reason?: string | null
          ended_at?: string | null
          ended_by?: string | null
          ends_on?: string
          half?: string | null
          id?: string
          leave_type_id?: string
          note?: string | null
          reason?: string | null
          request_key?: string
          school_id?: string
          source?: string
          staff_id?: string
          starts_on?: string
          state?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_leaves_absence_id_school_id_fkey"
            columns: ["absence_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_absences"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_leaves_applied_by_school_id_fkey"
            columns: ["applied_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_leaves_decided_by_school_id_fkey"
            columns: ["decided_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_leaves_ended_by_school_id_fkey"
            columns: ["ended_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_leaves_leave_type_id_school_id_fkey"
            columns: ["leave_type_id", "school_id"]
            isOneToOne: false
            referencedRelation: "leave_types"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_leaves_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_leaves_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      staff_leaving_ends: {
        Row: {
          changed_at: string
          created_at: string
          ended_from: string | null
          ended_to: string
          head_stays_ended: boolean
          id: string
          kind: string
          last_change: string
          left_on: string | null
          open: boolean
          removed_row: Json | null
          row_id: string
          school_id: string
          staff_id: string
        }
        Insert: {
          changed_at?: string
          created_at?: string
          ended_from?: string | null
          ended_to: string
          head_stays_ended?: boolean
          id?: string
          kind: string
          last_change?: string
          left_on?: string | null
          open?: boolean
          removed_row?: Json | null
          row_id: string
          school_id: string
          staff_id: string
        }
        Update: {
          changed_at?: string
          created_at?: string
          ended_from?: string | null
          ended_to?: string
          head_stays_ended?: boolean
          id?: string
          kind?: string
          last_change?: string
          left_on?: string | null
          open?: boolean
          removed_row?: Json | null
          row_id?: string
          school_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_leaving_ends_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_leaving_ends_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      staff_leaving_notices: {
        Row: {
          given_at: string
          id: string
          last_day: string
          note: string | null
          request_key: string
          school_id: string
          settled_at: string | null
          settled_by_staff_id: string | null
          settled_last_day: string | null
          staff_id: string
          taken_back_at: string | null
        }
        Insert: {
          given_at?: string
          id?: string
          last_day: string
          note?: string | null
          request_key: string
          school_id: string
          settled_at?: string | null
          settled_by_staff_id?: string | null
          settled_last_day?: string | null
          staff_id: string
          taken_back_at?: string | null
        }
        Update: {
          given_at?: string
          id?: string
          last_day?: string
          note?: string | null
          request_key?: string
          school_id?: string
          settled_at?: string | null
          settled_by_staff_id?: string | null
          settled_last_day?: string | null
          staff_id?: string
          taken_back_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_leaving_notices_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_leaving_notices_settled_by_staff_id_school_id_fkey"
            columns: ["settled_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "staff_leaving_notices_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      staff_pattern_checks: {
        Row: {
          checked_on: string
          school_id: string
          staff_id: string
        }
        Insert: {
          checked_on: string
          school_id: string
          staff_id: string
        }
        Update: {
          checked_on?: string
          school_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_pattern_checks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_pattern_checks_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      staff_patterns: {
        Row: {
          attendance_ids: string[]
          checked_at: string
          deleted_at: string | null
          ended_at: string | null
          facts: Json
          found_on: string
          id: string
          key: string
          kind: string
          request_ids: string[]
          school_id: string
          staff_id: string
          substitution_ids: string[]
        }
        Insert: {
          attendance_ids?: string[]
          checked_at?: string
          deleted_at?: string | null
          ended_at?: string | null
          facts: Json
          found_on?: string
          id?: string
          key: string
          kind: string
          request_ids?: string[]
          school_id: string
          staff_id: string
          substitution_ids?: string[]
        }
        Update: {
          attendance_ids?: string[]
          checked_at?: string
          deleted_at?: string | null
          ended_at?: string | null
          facts?: Json
          found_on?: string
          id?: string
          key?: string
          kind?: string
          request_ids?: string[]
          school_id?: string
          staff_id?: string
          substitution_ids?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "staff_patterns_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_patterns_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_admissions: {
        Row: {
          admitted_on: string
          class_level_id: string | null
          created_at: string
          entered_in_error_admission_no: string | null
          entered_in_error_at: string | null
          entered_in_error_by: string | null
          entered_in_error_note: string | null
          id: string
          leaving_reason: string | null
          left_on: string | null
          school_id: string
          student_id: string
          updated_at: string
        }
        Insert: {
          admitted_on: string
          class_level_id?: string | null
          created_at?: string
          entered_in_error_admission_no?: string | null
          entered_in_error_at?: string | null
          entered_in_error_by?: string | null
          entered_in_error_note?: string | null
          id?: string
          leaving_reason?: string | null
          left_on?: string | null
          school_id: string
          student_id: string
          updated_at?: string
        }
        Update: {
          admitted_on?: string
          class_level_id?: string | null
          created_at?: string
          entered_in_error_admission_no?: string | null
          entered_in_error_at?: string | null
          entered_in_error_by?: string | null
          entered_in_error_note?: string | null
          id?: string
          leaving_reason?: string | null
          left_on?: string | null
          school_id?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_admissions_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_admissions_entered_in_error_by_fkey"
            columns: ["entered_in_error_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_admissions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_admissions_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_claims: {
        Row: {
          confidence: number | null
          created_at: string
          entered_via: string | null
          field: string
          id: string
          school_id: string
          source: string | null
          source_document_id: string | null
          source_region: Json | null
          status: string
          student_id: string
          updated_at: string
          value: string
          verified_at: string | null
          verified_by: string | null
          verified_by_guardian: string | null
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          entered_via?: string | null
          field: string
          id?: string
          school_id: string
          source?: string | null
          source_document_id?: string | null
          source_region?: Json | null
          status?: string
          student_id: string
          updated_at?: string
          value: string
          verified_at?: string | null
          verified_by?: string | null
          verified_by_guardian?: string | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          entered_via?: string | null
          field?: string
          id?: string
          school_id?: string
          source?: string | null
          source_document_id?: string | null
          source_region?: Json | null
          status?: string
          student_id?: string
          updated_at?: string
          value?: string
          verified_at?: string | null
          verified_by?: string | null
          verified_by_guardian?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_claims_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_claims_source_document_id_fkey"
            columns: ["source_document_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_claims_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_claims_verified_by_guardian_school_id_fkey"
            columns: ["verified_by_guardian", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_claims_verified_by_school_id_fkey"
            columns: ["verified_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_emergency_contacts: {
        Row: {
          created_at: string
          full_name: string
          id: string
          phone: string
          position: number
          relation: string
          school_id: string
          student_id: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          full_name: string
          id?: string
          phone: string
          position: number
          relation: string
          school_id: string
          student_id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          full_name?: string
          id?: string
          phone?: string
          position?: number
          relation?: string
          school_id?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_emergency_contacts_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_emergency_contacts_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_group_classes: {
        Row: {
          class_level_id: string
          group_id: string
          school_id: string
        }
        Insert: {
          class_level_id: string
          group_id: string
          school_id: string
        }
        Update: {
          class_level_id?: string
          group_id?: string
          school_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_group_classes_class_level_id_school_id_fkey"
            columns: ["class_level_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_levels"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_group_classes_group_id_school_id_fkey"
            columns: ["group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_group_classes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      student_group_members: {
        Row: {
          created_at: string
          group_id: string
          id: string
          school_id: string
          student_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          created_at?: string
          group_id: string
          id?: string
          school_id: string
          student_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          group_id?: string
          id?: string
          school_id?: string
          student_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_group_members_group_id_school_id_fkey"
            columns: ["group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_groups"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_group_members_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_group_members_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_group_posts: {
        Row: {
          created_at: string
          id: string
          member_id: string
          post: string
          school_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          member_id: string
          post: string
          school_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          member_id?: string
          post?: string
          school_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_group_posts_member_id_school_id_fkey"
            columns: ["member_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_group_members"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_group_posts_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      student_groups: {
        Row: {
          about: string | null
          all_classes: boolean
          closed_on: string | null
          colour: string | null
          created_at: string
          id: string
          kind: string
          last_closed_on: string | null
          learns: string | null
          name: string
          note: string | null
          places: number | null
          school_id: string
          updated_at: string
        }
        Insert: {
          about?: string | null
          all_classes?: boolean
          closed_on?: string | null
          colour?: string | null
          created_at?: string
          id?: string
          kind: string
          last_closed_on?: string | null
          learns?: string | null
          name: string
          note?: string | null
          places?: number | null
          school_id: string
          updated_at?: string
        }
        Update: {
          about?: string | null
          all_classes?: boolean
          closed_on?: string | null
          colour?: string | null
          created_at?: string
          id?: string
          kind?: string
          last_closed_on?: string | null
          learns?: string | null
          name?: string
          note?: string | null
          places?: number | null
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_groups_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      student_guardians: {
        Row: {
          // The confirmation columns carry NO foreign key to auth.users by
          // design: the stamp is a historical fact that must survive the
          // account (migration 20260806120000).
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          denied_at: string | null
          denied_by: string | null
          guardian_id: string
          id: string
          is_primary_contact: boolean
          relation: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          denied_at?: string | null
          denied_by?: string | null
          guardian_id: string
          id?: string
          is_primary_contact?: boolean
          relation?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          confirmed_at?: string | null
          confirmed_by?: string | null
          created_at?: string
          denied_at?: string | null
          denied_by?: string | null
          guardian_id?: string
          id?: string
          is_primary_contact?: boolean
          relation?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_guardians_guardian_id_school_id_fkey"
            columns: ["guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_guardians_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_guardians_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_health: {
        Row: {
          allergies: string | null
          blood_group: string | null
          conditions: string | null
          created_at: string
          id: string
          medicines: string | null
          notes: string | null
          school_id: string
          student_id: string
          updated_at: string
        }
        Insert: {
          allergies?: string | null
          blood_group?: string | null
          conditions?: string | null
          created_at?: string
          id?: string
          medicines?: string | null
          notes?: string | null
          school_id: string
          student_id: string
          updated_at?: string
        }
        Update: {
          allergies?: string | null
          blood_group?: string | null
          conditions?: string | null
          created_at?: string
          id?: string
          medicines?: string | null
          notes?: string | null
          school_id?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_health_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_health_student_school_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_health_notes: {
        Row: {
          body: string
          id: string
          noted_at: string
          school_id: string
          student_id: string
          written_by: string | null
          written_by_name: string
        }
        Insert: {
          body: string
          id?: string
          noted_at?: string
          school_id: string
          student_id: string
          written_by?: string | null
          written_by_name: string
        }
        Update: {
          body?: string
          id?: string
          noted_at?: string
          school_id?: string
          student_id?: string
          written_by?: string | null
          written_by_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "student_health_notes_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_health_notes_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_last_days: {
        Row: {
          admission_id: string
          ended: Json | null
          id: string
          last_day: string
          recorded_at: string
          recorded_by: string | null
          school_id: string
          student_id: string
          was_last_day: string | null
          why: string | null
        }
        Insert: {
          admission_id: string
          ended?: Json | null
          id?: string
          last_day: string
          recorded_at?: string
          recorded_by?: string | null
          school_id: string
          student_id: string
          was_last_day?: string | null
          why?: string | null
        }
        Update: {
          admission_id?: string
          ended?: Json | null
          id?: string
          last_day?: string
          recorded_at?: string
          recorded_by?: string | null
          school_id?: string
          student_id?: string
          was_last_day?: string | null
          why?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_last_days_admission_id_student_id_school_id_fkey"
            columns: ["admission_id", "student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_admissions"
            referencedColumns: ["id", "student_id", "school_id"]
          },
          {
            foreignKeyName: "student_last_days_recorded_by_school_id_fkey"
            columns: ["recorded_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_last_days_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_last_days_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      student_leaves: {
        Row: {
          ends_on: string
          ends_on_was: string | null
          id: string
          note: string | null
          reason: string | null
          reason_given_at: string | null
          reason_given_by_name: string | null
          reason_given_by_user_id: string | null
          reason_given_source: string | null
          reason_note: string | null
          request_key: string
          school_id: string
          shortened_at: string | null
          source: string
          starts_on: string
          student_id: string
          taken_back_by_name: string | null
          taken_back_by_user_id: string | null
          taken_back_source: string | null
          told_at: string
          told_by_guardian_id: string | null
          told_by_name: string
          told_by_staff_id: string | null
          told_by_user_id: string | null
          withdrawn_at: string | null
        }
        Insert: {
          ends_on: string
          ends_on_was?: string | null
          id?: string
          note?: string | null
          reason?: string | null
          reason_given_at?: string | null
          reason_given_by_name?: string | null
          reason_given_by_user_id?: string | null
          reason_given_source?: string | null
          reason_note?: string | null
          request_key: string
          school_id: string
          shortened_at?: string | null
          source: string
          starts_on: string
          student_id: string
          taken_back_by_name?: string | null
          taken_back_by_user_id?: string | null
          taken_back_source?: string | null
          told_at?: string
          told_by_guardian_id?: string | null
          told_by_name: string
          told_by_staff_id?: string | null
          told_by_user_id?: string | null
          withdrawn_at?: string | null
        }
        Update: {
          ends_on?: string
          ends_on_was?: string | null
          id?: string
          note?: string | null
          reason?: string | null
          reason_given_at?: string | null
          reason_given_by_name?: string | null
          reason_given_by_user_id?: string | null
          reason_given_source?: string | null
          reason_note?: string | null
          request_key?: string
          school_id?: string
          shortened_at?: string | null
          source?: string
          starts_on?: string
          student_id?: string
          taken_back_by_name?: string | null
          taken_back_by_user_id?: string | null
          taken_back_source?: string | null
          told_at?: string
          told_by_guardian_id?: string | null
          told_by_name?: string
          told_by_staff_id?: string | null
          told_by_user_id?: string | null
          withdrawn_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "student_leaves_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "student_leaves_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_leaves_told_by_guardian_id_school_id_fkey"
            columns: ["told_by_guardian_id", "school_id"]
            isOneToOne: false
            referencedRelation: "guardians"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "student_leaves_told_by_staff_id_school_id_fkey"
            columns: ["told_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      students: {
        Row: {
          aadhaar: string | null
          admission_no: string | null
          archived_at: string | null
          confidence: number | null
          created_at: string
          date_of_birth: string | null
          entered_via: string | null
          father_name: string | null
          full_name: string
          gender: string | null
          id: string
          mother_name: string | null
          school_id: string
          social_category: string | null
          source: string | null
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          aadhaar?: string | null
          admission_no?: string | null
          archived_at?: string | null
          confidence?: number | null
          created_at?: string
          date_of_birth?: string | null
          entered_via?: string | null
          father_name?: string | null
          full_name: string
          gender?: string | null
          id?: string
          mother_name?: string | null
          school_id: string
          social_category?: string | null
          source?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          aadhaar?: string | null
          admission_no?: string | null
          archived_at?: string | null
          confidence?: number | null
          created_at?: string
          date_of_birth?: string | null
          entered_via?: string | null
          father_name?: string | null
          full_name?: string
          gender?: string | null
          id?: string
          mother_name?: string | null
          school_id?: string
          social_category?: string | null
          source?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "students_school_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "students_verified_by_fkey"
            columns: ["verified_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      subject_enrollments: {
        Row: {
          created_at: string
          id: string
          school_id: string
          session_id: string
          source: string
          status: string
          student_id: string
          subject_id: string
          teaching_group_id: string | null
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          school_id: string
          session_id: string
          source: string
          status?: string
          student_id: string
          subject_id: string
          teaching_group_id?: string | null
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          school_id?: string
          session_id?: string
          source?: string
          status?: string
          student_id?: string
          subject_id?: string
          teaching_group_id?: string | null
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subject_enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subject_enrollments_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "subject_enrollments_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "subject_enrollments_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "subject_enrollments_teaching_group_id_session_id_school_id_fkey"
            columns: ["teaching_group_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      subjects: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          name: string
          school_id: string
          short_name: string | null
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
          school_id: string
          short_name?: string | null
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
          school_id?: string
          short_name?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "subjects_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      substitutions: {
        Row: {
          absence_id: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cancelled_why: string | null
          confirmed_at: string
          confirmed_by: string
          id: string
          kind: string
          lesson_id: string
          on_date: string
          school_id: string
          staff_id: string
        }
        Insert: {
          absence_id?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_why?: string | null
          confirmed_at?: string
          confirmed_by: string
          id?: string
          kind: string
          lesson_id: string
          on_date: string
          school_id: string
          staff_id: string
        }
        Update: {
          absence_id?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cancelled_why?: string | null
          confirmed_at?: string
          confirmed_by?: string
          id?: string
          kind?: string
          lesson_id?: string
          on_date?: string
          school_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "substitutions_absence_id_school_id_fkey"
            columns: ["absence_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff_absences"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "substitutions_cancelled_by_school_id_fkey"
            columns: ["cancelled_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "substitutions_confirmed_by_school_id_fkey"
            columns: ["confirmed_by", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "substitutions_lesson_id_school_id_fkey"
            columns: ["lesson_id", "school_id"]
            isOneToOne: false
            referencedRelation: "lessons"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "substitutions_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "substitutions_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      teaching_assignments: {
        Row: {
          created_at: string
          id: string
          note: string | null
          school_id: string
          staff_id: string
          teaching_group_id: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          created_at?: string
          id?: string
          note?: string | null
          school_id: string
          staff_id: string
          teaching_group_id: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          created_at?: string
          id?: string
          note?: string | null
          school_id?: string
          staff_id?: string
          teaching_group_id?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "teaching_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teaching_assignments_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "teaching_assignments_teaching_group_id_school_id_fkey"
            columns: ["teaching_group_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      teaching_group_sections: {
        Row: {
          created_at: string
          id: string
          school_id: string
          section_id: string
          session_id: string
          teaching_group_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          school_id: string
          section_id: string
          session_id: string
          teaching_group_id: string
        }
        Update: {
          created_at?: string
          id?: string
          school_id?: string
          section_id?: string
          session_id?: string
          teaching_group_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "teaching_group_sections_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teaching_group_sections_section_id_session_id_school_id_fkey"
            columns: ["section_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "session_id", "school_id"]
          },
          {
            foreignKeyName: "teaching_group_sections_teaching_group_id_session_id_schoo_fkey"
            columns: ["teaching_group_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "teaching_groups"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
      teaching_groups: {
        Row: {
          class_subject_id: string | null
          closed_on: string | null
          created_at: string
          id: string
          kind: string
          name: string | null
          school_id: string
          session_id: string
          subject_id: string
          updated_at: string
        }
        Insert: {
          class_subject_id?: string | null
          closed_on?: string | null
          created_at?: string
          id?: string
          kind: string
          name?: string | null
          school_id: string
          session_id: string
          subject_id: string
          updated_at?: string
        }
        Update: {
          class_subject_id?: string | null
          closed_on?: string | null
          created_at?: string
          id?: string
          kind?: string
          name?: string | null
          school_id?: string
          session_id?: string
          subject_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "teaching_groups_class_subject_id_school_id_fkey"
            columns: ["class_subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "class_subjects"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "teaching_groups_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teaching_groups_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "teaching_groups_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      timetable_periods: {
        Row: {
          created_at: string
          ends_at: string
          id: string
          name: string
          school_id: string
          session_id: string
          starts_at: string
          updated_at: string
        }
        Insert: {
          created_at?: string
          ends_at: string
          id?: string
          name: string
          school_id: string
          session_id: string
          starts_at: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          ends_at?: string
          id?: string
          name?: string
          school_id?: string
          session_id?: string
          starts_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "timetable_periods_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "timetable_periods_session_id_school_id_fkey"
            columns: ["session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "academic_sessions"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      transfer_package_sends: {
        Row: {
          id: string
          issue_ids: string[]
          school_id: string
          sent_at: string
          sent_by_staff_id: string | null
          student_id: string
          to_email: string
        }
        Insert: {
          id?: string
          issue_ids: string[]
          school_id: string
          sent_at?: string
          sent_by_staff_id?: string | null
          student_id: string
          to_email: string
        }
        Update: {
          id?: string
          issue_ids?: string[]
          school_id?: string
          sent_at?: string
          sent_by_staff_id?: string | null
          student_id?: string
          to_email?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_package_sends_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_package_sends_sent_by_staff_id_school_id_fkey"
            columns: ["sent_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "transfer_package_sends_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      transfer_udise_releases: {
        Row: {
          admission_id: string
          id: string
          marked_at: string
          marked_by_staff_id: string | null
          school_id: string
          student_id: string
        }
        Insert: {
          admission_id: string
          id?: string
          marked_at?: string
          marked_by_staff_id?: string | null
          school_id: string
          student_id: string
        }
        Update: {
          admission_id?: string
          id?: string
          marked_at?: string
          marked_by_staff_id?: string | null
          school_id?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transfer_udise_releases_admission_id_student_id_school_id_fkey"
            columns: ["admission_id", "student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_admissions"
            referencedColumns: ["id", "student_id", "school_id"]
          },
          {
            foreignKeyName: "transfer_udise_releases_marked_by_staff_id_school_id_fkey"
            columns: ["marked_by_staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "transfer_udise_releases_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transfer_udise_releases_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      verification_tasks: {
        Row: {
          claim_id: string | null
          created_at: string
          created_by: string | null
          details: NonNullable<Json>
          document_id: string | null
          due_at: string | null
          field: string | null
          id: string
          notified_at: string | null
          reason: string
          resolution_action: string | null
          resolved_at: string | null
          resolved_by: string | null
          route_target: string
          school_id: string
          status: string
          student_id: string | null
          updated_at: string
        }
        Insert: {
          claim_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: NonNullable<Json>
          document_id?: string | null
          due_at?: string | null
          field?: string | null
          id?: string
          notified_at?: string | null
          reason: string
          resolution_action?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          route_target?: string
          school_id: string
          status?: string
          student_id?: string | null
          updated_at?: string
        }
        Update: {
          claim_id?: string | null
          created_at?: string
          created_by?: string | null
          details?: NonNullable<Json>
          document_id?: string | null
          due_at?: string | null
          field?: string | null
          id?: string
          notified_at?: string | null
          reason?: string
          resolution_action?: string | null
          resolved_at?: string | null
          resolved_by?: string | null
          route_target?: string
          school_id?: string
          status?: string
          student_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "verification_tasks_claim_fk"
            columns: ["claim_id", "school_id"]
            isOneToOne: false
            referencedRelation: "student_claims"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "verification_tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_tasks_document_id_school_id_fkey"
            columns: ["document_id", "school_id"]
            isOneToOne: false
            referencedRelation: "documents"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "verification_tasks_resolved_by_fkey"
            columns: ["resolved_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_tasks_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "verification_tasks_student_id_school_id_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      vocab: {
        Row: {
          archived_at: string | null
          code: string
          created_at: string
          domain: string
          id: string
          label: string
          meta: NonNullable<Json>
          school_id: string | null
          sort_order: number | null
        }
        Insert: {
          archived_at?: string | null
          code: string
          created_at?: string
          domain: string
          id?: string
          label: string
          meta?: NonNullable<Json>
          school_id?: string | null
          sort_order?: number | null
        }
        Update: {
          archived_at?: string | null
          code?: string
          created_at?: string
          domain?: string
          id?: string
          label?: string
          meta?: NonNullable<Json>
          school_id?: string | null
          sort_order?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "vocab_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      waitlist: {
        Row: {
          city: string
          contact: string
          contact_kind: string
          created_at: string
          id: string
          name: string
          role: string
          school: string
          source: string
        }
        Insert: {
          city?: string
          contact: string
          contact_kind: string
          created_at?: string
          id?: string
          name?: string
          role?: string
          school?: string
          source?: string
        }
        Update: {
          city?: string
          contact?: string
          contact_kind?: string
          created_at?: string
          id?: string
          name?: string
          role?: string
          school?: string
          source?: string
        }
        Relationships: []
      }
      workspace_documents: {
        Row: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          file_id: string | null
          id: string
          is_template: boolean
          kind: string
          layout_id: string | null
          locked_by: string | null
          locked_until: string | null
          owner_id: string
          school_id: string
          staff_id: string | null
          student_id: string | null
          title: string
          updated_at: string
          version_no: number
        }
        Insert: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          file_id?: string | null
          id?: string
          is_template?: boolean
          kind: string
          layout_id?: string | null
          locked_by?: string | null
          locked_until?: string | null
          owner_id: string
          school_id: string
          staff_id?: string | null
          student_id?: string | null
          title: string
          updated_at?: string
          version_no?: number
        }
        Update: {
          created_at?: string
          deleted_at?: string | null
          deleted_by?: string | null
          file_id?: string | null
          id?: string
          is_template?: boolean
          kind?: string
          layout_id?: string | null
          locked_by?: string | null
          locked_until?: string | null
          owner_id?: string
          school_id?: string
          staff_id?: string | null
          student_id?: string | null
          title?: string
          updated_at?: string
          version_no?: number
        }
        Relationships: [
          {
            foreignKeyName: "workspace_documents_file_id_school_id_fkey"
            columns: ["file_id", "school_id"]
            isOneToOne: false
            referencedRelation: "files"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "workspace_documents_layout_fkey"
            columns: ["layout_id", "school_id"]
            isOneToOne: false
            referencedRelation: "document_layouts"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "workspace_documents_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "workspace_documents_staff_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "workspace_documents_student_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
    }
    Views: {
      class_roster: {
        Row: {
          admission_no: string | null
          archived_at: string | null
          confidence: number | null
          enrollment_id: string | null
          full_name: string | null
          id: string | null
          roll_no: string | null
          school_id: string | null
          section_id: string | null
          session_id: string | null
          source: string | null
          valid_from: string | null
          verified_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_section_id_session_id_school_id_fkey"
            columns: ["section_id", "session_id", "school_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id", "session_id", "school_id"]
          },
        ]
      }
    }
    Functions: {
      absence_reasons: {
        Args: { p_absences: string[]; p_school: string }
        Returns: {
          absence_id: string
          reason: string
        }[]
      }
      accept_admission_application: {
        Args: {
          p_admission_no: string
          p_admitted_on: string
          p_application_id: string
          p_class_level_id: string
          p_date_of_birth: string
          p_from: string
          p_full_name: string
          p_links?: Json
          p_roll_no?: string
          p_section_id?: string
        }
        Returns: Json
      }
      accept_request: { Args: { p_request_id: string }; Returns: undefined }
      activate_layout: { Args: { p_layout: string }; Returns: undefined }
      add_bus_route: {
        Args: {
          p_bus: string
          p_from: string
          p_name: string
          p_reason?: string
          p_school: string
          p_until?: string
        }
        Returns: string
      }
      // A time is null when the bus does not stop there on that journey.
      add_bus_stop: {
        Args: {
          p_from: string
          p_name: string
          p_reason?: string
          p_route: string
          p_to_home: string | null
          p_to_school: string | null
          p_until?: string
        }
        Returns: string
      }
      // add_rahat_team_member and end_rahat_team_member are reachable ONLY
      // through the service role: Rahat's own tools put an account on the
      // Rahat team or take it off (npm run team:add). A typed entry here is
      // not a grant.
      add_collect_person: {
        Args: {
          p_name: string
          p_phone: string
          p_relation: string
          p_student: string
          p_who?: string | null
        }
        Returns: string
      }
      add_rahat_team_member: { Args: { p_full_name: string; p_user: string }; Returns: string }
      add_health_note: { Args: { p_body: string; p_student: string }; Returns: string }
      add_medical_visit: {
        Args: {
          p_came_at: string | null
          p_details: string | null
          p_given: string | null
          p_key: string
          p_left_at: string | null
          p_outcome: string | null
          p_reason: string
          p_student: string
          p_tell_family: boolean | null
        }
        Returns: string
      }
      add_meeting: {
        Args: {
          p_card?: string
          p_invites?: Json
          p_link?: string
          p_minutes: number
          p_note?: string
          p_place?: string
          p_request_key: string
          p_school_id: string
          p_starts_at: string
          p_starts_on: string
          p_title: string
          p_until_on?: string
          p_weekdays?: number[]
        }
        Returns: string
      }
      admin_hand_on_finished: { Args: { p_hand_over: number; p_step: string }; Returns: undefined }
      admin_hand_on_offered: { Args: { p_school: string; p_staff: string }; Returns: boolean }
      admin_hand_on_settle: { Args: { p_hand_over: number }; Returns: boolean }
      admin_hand_on_sign_in: { Args: { p_email: string; p_user: string }; Returns: undefined }
      // Kept by hand: the account's sign-in and the payload's words can be empty
      // (an account no longer signed in, an address the account never had).
      admin_hand_ons_to_finish: {
        Args: { p_limit?: number; p_settled?: string }
        Returns: {
          by_name: string | null
          copies: string[]
          hand_over: number
          next_email: string | null
          next_name: string | null
          previous_email: string | null
          previous_name: string | null
          school_id: string
          school_name: string
          staff_id: string
          tell_before: boolean
          tell_next: boolean
          user_id: string | null
        }[]
      }
      admin_hand_over_months: {
        Args: { p_school: string }
        Returns: { first_month: string; staff_id: string }[]
      }
      admin_holds: { Args: { p_code: string }; Returns: boolean }
      // Kept by hand: capacity, free, seats_offered, standard_level and streams
      // can be empty (see admission_seats). Called only by Rahat's own functions.
      admission_class_states: {
        Args: { p_school_id: string; p_session_id: string }
        Returns: {
          capacity: number | null
          class_level_id: string
          class_name: string
          free: number | null
          new_children: number
          offered: boolean
          placed: number
          seats_offered: number | null
          sections: number
          sort_order: number
          standard_level: number | null
          state: string
          streams: string[] | null
          transfer_only: boolean
          waiting_list_only: boolean
        }[]
      }
      // Kept by hand: a session's note for parents can be empty. Called only by
      // Rahat's own functions (docs/admissions.md, step 3).
      admission_offered_sessions: {
        Args: { p_school_id: string }
        Returns: {
          name: string
          note: string | null
          session_id: string
          starts_on: string
          taking: boolean
        }[]
      }
      admission_public_page: { Args: { p_slug: string }; Returns: Json }
      // Kept by hand, as admission_class_states above: seats are unknown when a
      // Section has none recorded, and a Class may have no level, new seats
      // offered or streams; Postgres records no nullability for a RETURNS TABLE column.
      admission_query_round: { Args: { p_scheme_id: string }; Returns: string }
      admission_seats: {
        Args: { p_school_id: string; p_session_id: string }
        Returns: {
          capacity: number | null
          class_level_id: string
          class_name: string
          free: number | null
          new_children: number
          offered: boolean
          placed: number
          seats_offered: number | null
          sections: number
          sort_order: number
          standard_level: number | null
          state: string
          streams: string[] | null
          transfer_only: boolean
          waiting_list_only: boolean
        }[]
      }
      admission_status: {
        Args: { p_code_hash: string; p_reference: string; p_slug: string }
        Returns: Json
      }
      admission_streams_ok: { Args: { streams: string[] }; Returns: boolean }
      admission_upload_target: { Args: { p_reference: string; p_slug: string }; Returns: Json }
      admit_and_place_student: {
        Args: {
          p_admission_no: string
          p_admitted_on: string
          p_class_level_id: string
          p_date_of_birth: string
          p_father_name: string
          p_full_name: string
          p_mother_name: string
          p_roll_no?: string
          p_school_id: string
          p_section_id?: string
        }
        Returns: Json
      }
      admit_child_with_family: {
        Args: {
          p_admission_no: string
          p_admitted_on: string
          p_class_level_id: string
          p_date_of_birth: string
          p_family?: Json
          p_father_name: string
          p_full_name: string
          p_mother_name: string
          p_roll_no?: string
          p_school_id: string
          p_section_id?: string
        }
        Returns: Json
      }
      admit_student: {
        Args: {
          p_admitted_on: string
          p_class_level_id: string
          p_roll_no?: string
          p_section_id?: string
          p_student_id: string
        }
        Returns: Json
      }
      announce_calendar_change: { Args: { p_day: string; p_what: string }; Returns: string }
      // auth_account_exists, auth_account_id and auth_end_sessions are
      // reachable ONLY through the service-role admin client: EXECUTE is
      // revoked from anon and authenticated, because they answer about
      // somebody else's account. A typed entry here is not a grant.
      // auth_account_id is kept by hand as nullable: no sign-in, no id.
      answer_admission_question: {
        Args: { p_answer: string; p_question_id: string }
        Returns: undefined
      }
      // Kept by hand: a certificate given on paper carries no words (p_reply).
      answer_certificate_request: {
        Args: { p_outcome: string; p_reply?: string | null; p_request: string }
        Returns: undefined
      }
      answer_consent: {
        Args: { p_adult: boolean | null; p_agree: boolean; p_language: string; p_revision: number; p_shown: Json; p_students: string[]; p_version: number; p_who: string }
        Returns: string
      }
      answer_fit_question: { Args: { p_request: string; p_words: string }; Returns: undefined }
      answer_bus_mark: {
        Args: { p_about?: string; p_answer: string | null; p_mark: string; p_not_known?: boolean; p_student?: string }
        Returns: undefined
      }
      answer_bus_message: {
        Args: { p_answer: string; p_message: string }
        Returns: undefined
      }
      answer_meeting: {
        Args: { p_cant_come?: boolean; p_meeting_id: string; p_on: string; p_student?: string }
        Returns: undefined
      }
      answer_recheck: { Args: { p_card: string; p_choice: string }; Returns: string }
      application_notes: {
        Args: { p_application: string; s: string }
        Returns: {
          about_on: string
          body: string
          chain_id: string
          corrected: boolean
          done_at: string | null
          due_on: string | null
          entry_id: string
          kind: string
          mine: boolean
          noted_at: string
          on_record: boolean
          until_on: string | null
          writer_name: string | null
        }[]
      }
      // Called only inside the absence and cover functions (no grant to anyone).
      apply_leave: {
        Args: {
          p_ends: string
          p_half: string | null
          p_key: string
          p_note: string | null
          p_school: string
          p_staff: string
          p_starts: string
          p_reason?: string | null
          p_type: string
        }
        Returns: string
      }
      arranges_for_cover: { Args: { p_substitution: string }; Returns: boolean }
      arranges_for_lesson: { Args: { p_lesson: string }; Returns: boolean }
      // Called only inside the absence and cover functions (no grant to anyone).
      apply_long_leave_plan: {
        Args: { p_absence: string; p_class_teachers: Json; p_groups: Json }
        Returns: number
      }
      apply_notice_plan: {
        Args: { p_class_teachers: Json; p_groups: Json; p_staff: string }
        Returns: number
      }
      arranges_for_staff: {
        Args: { p_from: string; p_school: string; p_staff: string; p_to: string }
        Returns: boolean
      }
      ask_admission_question: {
        Args: { p_code_hash: string; p_question: string; p_reference: string; p_slug: string }
        Returns: string
      }
      ask_club_choices: {
        Args: { p_clubs: string[]; p_last_day: string; p_places_by?: string; p_school: string; p_take_turns?: boolean }
        Returns: string
      }
      ask_families_before_forms: { Args: Record<PropertyKey, never>; Returns: number }
      // Called only inside ask_families_before_forms() (no grant to anyone).
      ask_families_before_forms_at: { Args: { p_now: string }; Returns: number }
      ask_families_to_confirm: {
        Args: { p_reason?: string; p_students: string[] }
        Returns: number
      }
      // Called only by the triggers of 20261225060000; nobody may call it directly.
      ask_family_before_certificate: {
        Args: {
          p_certificate: string
          p_document: string
          p_request: string
          p_school: string
          p_student: string
        }
        Returns: undefined
      }
      ask_family_to_check: {
        Args: { p_field: string; p_note?: string; p_student: string }
          Returns: string
        }
      ask_for_certificate: {
        Args: {
          p_certificate: string
          p_key: string
          p_purpose: string
          p_school: string
          p_student: string
        }
        Returns: string
      }
      attendance_rule_counts: {
        Args: { p_rule: string; p_section?: string }
        Returns: {
          absent: number
          approved_leave: number
          counted_until: string
          medical_leave: number
          present: number
          section_id: string
          student_id: string
        }[]
      }
      // Called only inside send_notice() (no grant to anyone).
      audience_children: { Args: { p_audience: string; p_targets: string[]; s: string }; Returns: string[] }
      // Called only inside send_notice() (no grant to anyone).
      audience_staff: { Args: { p_audience: string; p_targets: string[]; s: string }; Returns: string[] }
      auth_account_exists: { Args: { addr: string }; Returns: boolean }
      auth_account_id: { Args: { addr: string }; Returns: string | null }
      auth_end_sessions: { Args: { target: string }; Returns: number }
      belongs_to_school: { Args: { s: string }; Returns: boolean }
      blank_marks_i_see: { Args: { p_students: string[] }; Returns: { test_id: string; student_id: string }[] }
      // Called only inside family_forms_due() and board_registration() (no grant to anyone).
      board_form_window: {
        Args: { p_school: string; p_year: number }
        Returns: {
          closes_on: string
          opens_on: string
        }[]
      }
      board_registration: {
        Args: { p_school: string }
        Returns: {
          asks_from: string
          asks_until: string
          children: Json
          section_id: string
          standard_level: number
        }[]
      }
      boards_i_follow: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Kept by hand: a child may have no relation, phone or email recorded;
      // Postgres records no nullability for a RETURNS TABLE column.
      build_entry_list: {
        Args: { p_class_level_id: string; p_scheme_id: string }
        Returns: string
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_answers_to: {
        Args: { p_mark: string }
        Returns: Json
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_change_logged: {
        Args: {
          p_becomes: Json
          p_bus?: string
          p_from?: string
          p_reason?: string
          p_route?: string
          p_school: string
          p_stop?: string
          p_student?: string
          p_until?: string
          p_was: Json
          p_what: string
        }
        Returns: undefined
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_child_section: { Args: { p_day: string; p_student: string }; Returns: string | null }
      // Called only inside the transport functions (no grant to anyone).
      bus_crew_dated: {
        Args: { s: string }
        Returns: {
          bus_id: string
          job: string
          staff_id: string
          valid_from: string
          valid_to: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_crew_days: {
        Args: {
          p_bus: string
          p_from: string
          p_job: string
          p_school: string
          p_until: string | null
        }
        Returns: Json
      }
      // valid_to is null while a turn has no last day.
      bus_crew_of: {
        Args: { p_school: string }
        Returns: {
          bus_id: string
          job: string
          staff_id: string
          valid_from: string
          valid_to: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone). p_at asks who had the bus on that day as it stood at that minute.
      bus_crew_on: {
        Args: { p_at?: string | null; p_day: string; p_school: string }
        Returns: {
          bus_id: string
          job: string
          staff_id: string
        }[]
      }
      // first_at and last_at are null when no stop has a time any more, driver and marshal when nobody is on the bus that day.
      bus_day: {
        Args: { p_day: string; p_school: string }
        Returns: {
          bus: string
          bus_id: string
          driver: string | null
          expected: number
          finished_at: string | null
          first_at: string | null
          last_at: string | null
          left_at: string | null
          marshal: string | null
          not_here: number
          on_board: number
          route: string
          route_id: string
          started_at: string | null
          trip: string
          unmarked: number
        }[]
      }
      // As my_bus_day.
      bus_day_children: {
        Args: { p_day: string; p_route: string; p_school: string; p_trip: string }
        Returns: {
          at_other_stop: boolean
          child: string
          is_new: boolean
          mark_id: string | null
          marked_by: string | null
          needs_person: boolean
          not_listed: boolean
          note: string | null
          passenger_id: string
          section: string | null
          state: string | null
          state_at: string | null
          state_stop: string | null
          stop_id: string | null
          student_id: string | null
          to_check: string | null
          to_name: string | null
          to_relation: string | null
          why_not: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_day_list: {
        Args: { p_day: string; p_route: string; p_school: string; p_student?: string; p_trip: string }
        Returns: {
          route_id: string
          stop_id: string
          student_id: string
          trip: string
          why_not: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_day_rows: {
        Args: { p_day: string; p_route: string; p_school: string; p_trip: string }
        Returns: {
          at_other_stop: boolean
          child: string
          is_new: boolean
          mark_id: string | null
          marked_by: string | null
          needs_person: boolean
          not_listed: boolean
          note: string | null
          passenger_id: string
          section: string | null
          state: string | null
          state_at: string | null
          state_stop: string | null
          stop_id: string | null
          student_id: string | null
          to_check: string | null
          to_name: string | null
          to_relation: string | null
          trip: string
          why_not: string | null
        }[]
      }
      // valid_to is null while nobody was to have the bus after them, and then_staff_id is null when nobody has it on the day after valid_to.
      bus_jobs_left_by: {
        Args: { p_day?: string | null; p_school: string; p_staff: string }
        Returns: {
          bus: string
          job: string
          then_staff_id: string | null
          valid_from: string
          valid_to: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_days_check: { Args: { p_from: string; p_until: string | null }; Returns: undefined }
      // Called only inside the transport functions (no grant to anyone).
      bus_days_set: {
        Args: {
          p_from: string
          p_of: string
          p_part: string | null
          p_school: string
          p_table: string
          p_until: string | null
          p_value: string | null
        }
        Returns: { becomes: Json; was: Json }
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_days_set_many: {
        Args: { p_days: Json; p_from: string; p_school: string; p_table: string }
        Returns: { becomes: Json; part: string | null; was: Json; whose: string }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_keeper_check: { Args: { p_school: string }; Returns: undefined }
      // Called only inside the transport functions (no grant to anyone).
      bus_may_collect: {
        Args: { p_at?: string | null; p_school: string; p_student: string }
        Returns: {
          guardian_id: string | null
          name: string
          person_id: string | null
          phone: string | null
          relation: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_me: {
        Args: { p_school: string }
        Returns: {
          name: string
          staff_id: string
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_message_answers: {
        Args: { p_message: string }
        Returns: Json
      }
      // minutes is null but for late and early, and where nobody said for how long the bus stopped; stop and stop_at for a child with no place on that bus; answers is a list of {answer, by, at}.
      bus_messages_to_family: {
        Args: { p_school: string }
        Returns: {
          answers: Json
          at: string
          bus: string
          child: string
          is_over: boolean
          message_id: string
          minutes: number | null
          note: string | null
          stop: string | null
          stop_at: string | null
          student_id: string
          trip: string
          what: string
        }[]
      }
      // The child only where an emergency names one, with no student_id while it is only the name that was written down; the driver and the marshal, who were on the bus then, only where it stopped or needs help; answers is a list of {answer, by, at}.
      bus_messages_to_school: {
        Args: { p_from: string; p_school: string }
        Returns: {
          answers: Json
          at: string
          bus: string
          by_job: string
          by_name: string
          child: string | null
          children: number
          driver: string | null
          driver_phone: string | null
          finished_at: string | null
          marshal: string | null
          marshal_phone: string | null
          message_id: string
          minutes: number | null
          note: string | null
          on_day: string
          route_id: string
          section: string | null
          stands: boolean
          student_id: string | null
          trip: string
          what: string
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_mine_today: {
        Args: { p_school: string }
        Returns: string[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_needs_person: {
        Args: { p_day: string; p_school: string; p_student: string }
        Returns: boolean
      }
      // student_id is null until whoever keeps transport says who a child who was not listed is; now_bus is another bus than bus when the child was found there; answers is a list of {answer, by, at}.
      bus_news: {
        Args: { p_from: string; p_school: string }
        Returns: {
          answers: Json
          at: string
          bus: string
          by_name: string
          child: string
          kind: string
          mark_id: string
          note: string | null
          now_at: string
          now_bus: string
          now_what: string
          now_with: string | null
          on_day: string
          section: string | null
          stop: string | null
          student_id: string | null
          to_check: string | null
          trip: string
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_no_tap: {
        Args: { p_at: string; p_journey: string; p_name: string; p_staff: string; p_student?: string }
        Returns: boolean
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_not_riding_teller: {
        Args: { p_school: string; p_student: string }
        Returns: {
          guardian_id: string | null
          name: string
          side: string
          staff_id: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone). Null when no bus ran the route.
      bus_on_route: {
        Args: { p_at?: string | null; p_day: string; p_route: string; p_school: string }
        Returns: string | null
      }
      // null while the school has given no number.
      bus_phone: {
        Args: { p_school: string }
        Returns: string | null
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_ride_begun: {
        Args: { p_day: string; p_school: string; p_student: string; p_trip: string }
        Returns: boolean
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_riders: { Args: { p_route: string; p_stop?: string }; Returns: string[] }
      // Called only inside the transport functions (no grant to anyone).
      bus_rides_after: { Args: { p_students: string[] }; Returns: undefined }
      // Called only inside the transport functions (no grant to anyone).
      bus_rides_ahead: {
        Args: { p_students: string[] }
        Returns: { rides: Json; student_id: string }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_rides_before: {
        Args: { p_reason: string | null; p_students: string[] }
        Returns: undefined
      }
      // The was_ columns are null on days the child had no place, bus, stop and at
      // on days they have none, valid_to when the change has no last day.
      bus_rides_changed: {
        Args: { p_school: string; p_since: string }
        Returns: {
          at: string | null
          bus: string | null
          changed_at: string
          reason: string | null
          stop: string | null
          student_id: string
          trip: string
          valid_from: string
          valid_to: string | null
          was_at: string | null
          was_bus: string | null
          was_stop: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_rides_differ: {
        Args: { p_becomes: Json | null; p_was: Json }
        Returns: {
          at: string | null
          bus: string | null
          stop: string | null
          trip: string
          valid_from: string
          valid_to: string | null
          was_at: string | null
          was_bus: string | null
          was_stop: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_rides_of: {
        Args: { p_students: string[] }
        Returns: {
          at: string
          bus: string
          bus_id: string
          stop: string
          student_id: string
          trip: string
          valid_from: string
          valid_to: string | null
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_route_overfull: { Args: { p_from: string; p_route: string }; Returns: boolean }
      // Called only inside the transport functions (no grant to anyone).
      bus_runs_route: {
        Args: { p_from: string; p_route: string; p_until: string | null }
        Returns: boolean
      }
      // phones is a list of {name, relation, phone}, may_collect of {guardian, person, name, relation}.
      bus_safety: {
        Args: { p_route: string; p_school: string; p_trip: string }
        Returns: {
          allergies: string | null
          blood_group: string | null
          may_collect: Json
          phones: Json
          student_id: string
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_say: {
        Args: { p_said: Json; p_school: string }
        Returns: string
      }
      bus_sign_in_address_moved: {
        Args: Record<PropertyKey, never>
        Returns: {
          admin_email: string
          full_name: string
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_standing: {
        Args: { p_journey: string }
        Returns: Database["public"]["Tables"]["bus_marks"]["Row"][]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_standing_on: {
        Args: { p_day: string; p_school: string; p_student?: string }
        Returns: Database["public"]["Tables"]["bus_marks"]["Row"][]
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_stops_there: {
        Args: { p_from: string; p_stop: string; p_trip: string; p_until: string | null }
        Returns: boolean
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_tap: {
        Args: { p_school: string; p_tap: Json }
        Returns: string
      }
      // Called only inside the transport functions (no grant to anyone).
      bus_was_not_on: {
        Args: { p_here: boolean; p_journey: string; p_name: string; p_staff: string; p_student: string }
        Returns: undefined
      }
      calendar_claim_read_planners: {
        Args: { p_limit?: number }
        Returns: {
          page_id: string
          storage_path: string
        }[]
      }
      // Called only inside the calendar's functions (no grant to anyone).
      calendar_closes_lesson: { Args: { p_day: string; p_lesson: string }; Returns: boolean }
      calendar_planner_pages_erased: { Args: { p_pages: Json }; Returns: number }
      calendar_planner_pages_read: { Args: { p_pages: Json }; Returns: number }
      calendar_unrecorded_planner_pages: {
        Args: { p_limit?: number }
        Returns: string[]
      }
      calendar_session_for_admin: {
        Args: { p_session: string }
        Returns: { ends_on: string; school_id: string; starts_on: string }[]
      }
      // Called only inside the calendar's functions (no grant to anyone).
      calendar_started: { Args: { p_session: string }; Returns: boolean }
      cancel_cover: { Args: { p_substitution: string }; Returns: undefined }
      cancel_leave: { Args: { p_leave: string }; Returns: undefined }
      // Called only inside family_confirm_state(), ask_family_before_certificate() and confirmation_sets_asks_aside() (no grant to anyone).
      certificate_ask_counts: { Args: { p_ask: string }; Returns: boolean }
      // Called only by the triggers of 20261225060000; nobody may call it directly.
      certificate_belongs_to_request: { Args: { p_document: string }; Returns: boolean }
      // Called only by the certificate request functions; nobody may call it directly.
      certificate_request_copy: {
        Args: { p_family: boolean; p_issued: string }
        Returns: string
      }
      // Called only by the certificate request functions; nobody may call it directly.
      certificate_request_document_state: {
        Args: { p_document: string; p_replaced: string[] }
        Returns: string
      }
      // Called only by the certificate request functions; nobody may call it directly.
      certificate_request_for_change: {
        Args: { p_request: string }
        Returns: Database["public"]["Tables"]["certificate_requests"]["Row"]
        SetofOptions: {
          from: "*"
          to: "certificate_requests"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      // Called only by the certificate request functions; nobody may call it directly.
      certificate_request_is_own_familys: {
        Args: { p_request: string; p_user: string }
        Returns: boolean
      }
      // Called only by the certificate request functions; nobody may call it directly.
      certificate_request_left_to_others: {
        Args: { p_request: string }
        Returns: boolean
      }
      // Called only by the certificate request functions; nobody may call it directly.
      certificate_request_parent: {
        Args: { p_student: string; s: string }
        Returns: {
          guardian_id: string
          name: string
        }[]
      }
      // Kept by hand: an open request has not been answered, and may have no
      // document yet; Postgres records no nullability for a RETURNS TABLE column.
      certificate_requests_for_office: {
        Args: { p_school: string; p_student?: string | null }
        Returns: {
          asked_at: string
          asked_by_name: string
          certificate: string
          child_name: string
          closed_at: string | null
          closed_by_name: string | null
          document_id: string | null
          document_opens: boolean
          document_state: string
          id: string
          issued_document_id: string | null
          made_at: string | null
          made_by_name: string | null
          outcome: string | null
          purpose: string
          reply: string | null
          student_id: string
          taken_back_at: string | null
        }[]
      }
      certificate_requests_only_the_admin_can_answer: {
        Args: { p_school: string }
        Returns: string[]
      }
      certificates_a_family_may_ask_for: {
        Args: { stu: string }
        Returns: {
          name: string
        }[]
      }
      // Kept by hand: p_part and p_ref may be null (back to going as before), which the generator cannot see.
      change_file_part: {
        Args: { p_document: string; p_part: string | null; p_ref: string | null; p_school: string }
        Returns: undefined
      }
      // Called only inside change_file_part() (no grant to anyone).
      change_file_part_on: {
        Args: { p_document: string; p_part: string; p_ref: string; p_school: string; p_today: string; p_user: string }
        Returns: undefined
      }
      change_homework: {
        Args: { p_body: string; p_due_on: string; p_files?: string[]; p_homework: string }
        Returns: boolean
      }
      change_leave_last_day: { Args: { p_last_on: string; p_leave: string }; Returns: undefined }
      cancel_meeting: { Args: { p_meeting_id: string }; Returns: undefined }
      cancel_meeting_day: { Args: { p_meeting_id: string; p_on: string }; Returns: undefined }
      call_off_section_move: { Args: { p_plan_id: string }; Returns: undefined }
      carry_out_section_moves: { Args: { p_now?: string }; Returns: Json }
      // case_rows, case_add, case_change and case_unlink are the Rahat team's
      // only way to a school's case file: nobody holds a right on a case
      // table, so there is no .from() for one. Each refuses anyone who is not
      // on the team (42501, hint case_team_only) before it looks at anything.
      // A row goes in and comes back as an object of its table's own columns
      // (Tables<"case_people"> and the rest give the shapes).
      case_add: { Args: { p_row: Json; p_table: string }; Returns: Json }
      // Kept by hand: empty when that case holds no such row.
      case_change: {
        Args: { p_case: string; p_change: Json; p_id: string; p_table: string }
        Returns: Json | null
      }
      // Called only inside the case functions (no grant to anyone).
      case_row_columns: { Args: { p_row: Json; p_table: string }; Returns: string }
      // Called only by the reply reader as the service role.
      case_mail_answer: { Args: { p_body: string; p_received: string; p_stop: boolean }; Returns: string }
      case_mail_file: {
        Args: {
          p_content_type: string
          p_file_id: string
          p_name: string
          p_part: number
          p_sha256: string
          p_size: number
          p_source: string
          p_storage_path: string
        }
        Returns: undefined
      }
      case_mail_reply_to: { Args: { p_token: string }; Returns: Json }
      case_mail_strays: { Args: Record<PropertyKey, never>; Returns: Json }
      case_mail_take: {
        Args: { p_email: string | null; p_from: string; p_provider_email_id: string; p_received_at: string; p_subject: string | null; p_to: string }
        Returns: Json
      }
      // Called only by the pg_cron job rahat-night (no grant to anyone).
      case_night_call: { Args: Record<PropertyKey, never>; Returns: number | null }
      // Kept by hand: since is null before a case's first saved night.
      case_night_cases: {
        Args: Record<PropertyKey, never>
        Returns: { case_id: string; school_id: string; school_name: string; since: string | null }[]
      }
      case_night_read: { Args: { p_case: string }; Returns: Json }
      // Called only inside case_night_save (no grant to anyone).
      case_night_ref: { Args: { p_case: string; p_new: string[]; p_ref: Json }; Returns: string | null }
      case_night_save: {
        Args: {
          p_brief: Json
          p_in_batch: boolean
          p_input: number
          p_model: string
          p_output: number
          p_run: string
          p_thought: Json
        }
        Returns: string
      }
      case_night_status: { Args: { p_case: string }; Returns: Json }
      case_rows: { Args: { p_case: string; p_table: string }; Returns: Json }
      // Called only inside the case functions (no grant to anyone).
      case_table_takes: { Args: { p_table: string; p_what: string }; Returns: boolean }
      // Called only inside the case functions (no grant to anyone).
      case_team_only: { Args: { p_table: string; p_what: string }; Returns: undefined }
      case_who_for: { Args: { p_case: string }; Returns: Json }
      case_unlink: {
        Args: { p_case: string; p_finding: string; p_from: string; p_table: string }
        Returns: boolean
      }
      change_layout_draft: {
        Args: { p_body: Json; p_layout: string; p_unplaced?: Json }
        Returns: undefined
      }
      change_meeting: {
        Args: {
          p_invites?: Json
          p_link?: string
          p_meeting_id: string
          p_minutes: number
          p_note?: string
          p_place?: string
          p_starts_at: string
          p_starts_on: string
          p_title: string
          p_until_on?: string
          p_weekdays?: number[]
        }
        Returns: undefined
      }
      change_remark: { Args: { p_body: string; p_remark: string }; Returns: undefined }
      check_entry_claims: { Args: { p_scheme_id: string }; Returns: Json }
      // Supabase's sign-in service alone runs it, before every sign-in (its
      // custom access token hook; no grant to anyone else).
      check_sign_in: { Args: { event: Json }; Returns: Json }
      child_attendance_rules_to_check: {
        Args: { p_students: string[] }
        Returns: {
          attendance: Json
          counted_until: string
          min_percent: number
          rule_id: string
          school_id: string
          student_id: string
        }[]
      }
      // valid_to is null while a place has no last day.
      child_bus: {
        Args: { p_school: string; p_student: string }
        Returns: {
          at: string
          bus: string
          stop: string
          trip: string
          valid_from: string
          valid_to: string | null
        }[]
      }
      // driver and marshal are null when nobody is on that bus today.
      child_bus_crew: {
        Args: { p_school: string; p_student: string }
        Returns: {
          driver: string | null
          marshal: string | null
          trip: string
        }[]
      }
      // answers is a list of {answer, by, at}; stop is null at the school.
      child_bus_record: {
        Args: { p_from: string; p_school: string; p_student: string; p_until: string }
        Returns: {
          answers: Json
          at: string
          at_other_stop: boolean
          bus: string
          by_name: string
          mark_id: string
          note: string | null
          on_day: string
          stop: string | null
          to_check: string | null
          to_name: string | null
          to_relation: string | null
          trip: string
          undone_at: string | null
          undone_by: string | null
          what: string
        }[]
      }
      child_collect_parents: {
        Args: { p_student: string }
        Returns: {
          full_name: string
          guardian_id: string
          relation: string
        }[]
      }
      child_collect_rule: {
        Args: { p_student: string }
        Returns: {
          keeps_list: string | null
          may_add: boolean
          may_mark_wrong: boolean
          may_record: boolean
          rule: string | null
        }[]
      }
      child_consents: {
        Args: { p_student: string }
        Returns: {
          agreed: boolean
          answer_id: string
          answered_at: string
          can_mark_mistake: boolean
          content_type: string | null
          language: string
          parent_name: string
          recorded_by_name: string | null
          relation: string | null
          revision: number
          signed_on: string | null
          stands: boolean
          storage_path: string | null
          version: number
        }[]
      }
      child_detail_checks: {
        Args: { p_student: string }
        Returns: {
          asked_at: string
          asked_by_name: string
          field: string
          id: string
          note: string | null
        }[]
      }
      child_details_confirmation: {
        Args: { p_student: string }
        Returns: {
          confirmed_at: string | null
          confirmed_by_name: string | null
          confirmed_by_relation: string | null
          needed_since: string | null
          reason: string | null
        }[]
      }
      child_emergency_card: {
        Args: { p_student: string }
        Returns: {
          allergies: string | null
          blood_group: string | null
          conditions: string | null
          contact_name: string | null
          contact_phone: string | null
          contact_relation: string | null
          emergency_contacts: Json
          medicines: string | null
        }[]
      }
      child_family_contacts: {
        Args: { p_student: string }
        Returns: {
          blood_group: string | null
          contact_email: string | null
          email: string | null
          full_name: string
          guardian_id: string
          holds_sign_in: boolean
          is_primary_contact: boolean
          pan: string | null
          phone: string | null
          relation: string | null
        }[]
      }
      child_certificates_lapsed: { Args: { p_student: string }; Returns: string[] }
      child_detail_changes: {
        Args: { p_student: string }
        Returns: {
          changed_at: string
          changed_by_name: string
          changed_by_relation: string | null
          field: string
          guardian_id: string | null
          id: string
          new_value: string | null
          old_value: string | null
          position: number | null
        }[]
      }
      child_leaving_teller: {
        Args: { p_student: string; s: string }
        Returns: {
          guardian_id: string
          name: string
        }[]
      }
      child_not_riding: {
        Args: { p_school: string; p_student: string }
        Returns: {
          on_day: string
          told_at: string
          told_by_name: string
          told_by_side: string
          trip: string
        }[]
      }
      // Kept by hand, for the same reason: a part the caller is not shown, or
      // one never recorded, is empty.
      child_note_line_is_wrong: { Args: { p_line: string }; Returns: boolean }
      child_note_line_note: { Args: { p_line: string }; Returns: string }
      child_note_lines_record: {
        Args: { p_lines: string[]; p_model: string; p_note: string }
        Returns: number
      }
      child_notes_to_read: {
        Args: { p_limit: number }
        Returns: {
          about_on: string
          body: string
          note_id: string
          school_id: string
          student_id: string
          writer_name: string
        }[]
      }
      child_pattern_hidden_by_me: { Args: { p_pattern: string }; Returns: boolean }
      child_patterns_record: {
        Args: { p_found: Json; p_school: string; p_student: string }
        Returns: number
      }
      child_patterns_to_check: {
        Args: { p_limit: number }
        Returns: {
          attendance: Json
          first_name: string
          marks: Json
          school_id: string
          student_id: string
        }[]
      }
      child_ids: {
        Args: { p_student: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          apaar_id: string | null
          pen: string | null
          changed_at: string | null
        }[]
      }
      child_record: {
        Args: { p_student: string }
        Returns: {
          aadhaar: string | null
          address: string | null
          date_of_birth: string | null
          father_name: string | null
          gender: string | null
          mother_name: string | null
          sees_details: boolean
          sees_family: boolean
          sees_gender_and_category: boolean
          social_category: string | null
          student_id: string
        }[]
      }
      child_family_files: {
        Args: { p_student: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          asks_file: string | null
          file_row_id: string
          given_at: string
          notice_id: string
          notice_title: string
          original_name: string
        }[]
      }
      child_forms_signed_on_paper: {
        Args: { p_student: string }
        Returns: {
          answer: string
          can_mark_mistake: boolean
          content_type: string
          issue_id: string
          issue_number: string
          issue_title: string
          notice_id: string
          notice_title: string
          paper_id: string
          recorded_at: string
          replaced: boolean
          storage_path: string
        }[]
      }
      child_handed_in: {
        Args: { stu: string }
        Returns: {
          // Kept by hand as nullable: work handed in once carries none.
          changed_at: string | null
          files: Json
          handed_in_at: string
          homework_id: string
        }[]
      }
      child_homework: {
        Args: { stu: string }
        Returns: {
          body: string
          // Kept by hand as nullable: a piece never changed carries none.
          changed_at: string | null
          due_on: string
          files: Json
          homework_id: string
          // Kept by hand as nullable: a child who did it carries none.
          not_done_at: string | null
          set_at: string
          set_by_name: string
          subject: string
        }[]
      }
      child_leave_i_record: { Args: { p_student: string; s: string }; Returns: boolean }
      // Called only inside tell_child_leave(), give_child_leave_reason() and withdraw_child_leave() (no grant to anyone).
      child_leave_teller: {
        Args: { p_student: string; s: string }
        Returns: {
          guardian_id: string | null
          name: string
          source: string
          staff_id: string | null
        }[]
      }
      child_never_placed: { Args: { p_student: string }; Returns: boolean }
      child_recorded_last_day: { Args: { s: string; stu: string }; Returns: string }
      child_signed_copies: {
        Args: { p_student: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          answers: string[] | null
          completed_at: string | null
          copy_id: string
          issue_id: string
          issue_number: string
          issue_title: string
          notice_id: string
          notice_title: string
          signatures_done: number
          signatures_needed: number
          storage_path: string | null
        }[]
      }
      child_still_at_school: { Args: { s: string; stu: string }; Returns: boolean }
      child_timeline: {
        Args: { p_student: string; s: string }
        Returns: {
          at: string | null
          detail: string | null
          happened_on: string
          ref_id: string | null
          what: string
        }[]
      }
      change_student_group_children: { Args: { p_changes: Json; p_school: string }; Returns: Json }
      child_leaving_stands: {
        Args: { p_day: string; p_school: string; p_student: string }
        Returns: {
          group_id: string | null
          item: string
          on_day: string | null
          ref: string
          title: string | null
        }[]
      }
      children_closed_to_me: { Args: { p_code: string }; Returns: string[] }
      children_closed_to_me_among: { Args: { p_children: string[]; p_code: string }; Returns: string[] }
      children_i_admit: { Args: Record<PropertyKey, never>; Returns: string[] }
      children_i_admit_among: { Args: { p_students: string[] }; Returns: string[] }
      children_i_class_teach: { Args: Record<PropertyKey, never>; Returns: string[] }
      children_i_may_read: { Args: Record<PropertyKey, never>; Returns: string[] }
      children_i_read_leave_of: { Args: Record<PropertyKey, never>; Returns: string[] }
      children_in_scope: { Args: { p_code: string }; Returns: string[] }
      choose_clubs: { Args: { p_clubs: string[]; p_round: string; p_student: string }; Returns: undefined }
      // Called only by the next-year list functions (no grant to anyone).
      class_after: { Args: { p_class_level: string; p_year: string }; Returns: string }
      // Called only by the next-year list functions (no grant to anyone).
      class_before: { Args: { p_class_level: string; p_year: string }; Returns: string }
      // Kept by hand: a notice's text can be empty and the reminder not yet
      // sent; Postgres records no nullability for a RETURNS TABLE column.
      class_family_notices: {
        Args: { p_section_id: string }
        Returns: {
          audience_label: string
          body: string
          done: number
          due_on: string
          families: number
          lead_days: number | null
          level: string
          notice_id: string
          reminded_at: string | null
          sender_name: string
          sent_at: string
          title: string
        }[]
      }
      claim_old_feedback_pictures: {
        Args: { p_limit?: number }
        Returns: {
          feedback_id: string
          storage_path: string
        }[]
      }
      claim_request: {
        Args: { p_request_id: string }
        Returns: {
          claimed_by_name: string
          mine: boolean
        }[]
      }
      // Called only by the pg_cron job rahat-clock (no grant to anyone).
      class_open_on: {
        Args: { p_class_level: string; p_day: string; p_school: string }
        Returns: boolean
      }
      clock_call: { Args: Record<PropertyKey, never>; Returns: number | null }
      // Kept by hand: either time is null before the clock has run.
      clock_last_run: {
        Args: { s: string }
        Returns: { last_ok_at: string | null; last_run_at: string | null }[]
      }
      close_issue_request: { Args: { p_request: string }; Returns: undefined }
      close_notice: { Args: { p_notice_id: string }; Returns: undefined }
      close_memory: { Args: { p_entry: string; p_until: string }; Returns: undefined }
      close_record_note: { Args: { p_note: string; p_until: string }; Returns: undefined }
      // Kept by hand: a child may be in no Section, his family may not have
      // answered, and he may have been given no club; Postgres records no
      // nullability for a RETURNS TABLE column.
      club_round_children: {
        Args: { p_round: string }
        Returns: {
          admission_no: string | null
          answered: boolean
          choice: number | null
          chosen_at: string | null
          chosen_by_name: string | null
          chosen_by_relation: string | null
          clubs: string[] | null
          full_name: string
          now_in: string[]
          offered: string[]
          on_rahat: boolean
          place: string | null
          placed: boolean
          roll_no: string | null
          section_id: string | null
          student_id: string
          turn: number | null
        }[]
      }
      codes_for_child: { Args: { p_student: string; s: string }; Returns: string[] }
      codes_for_section: { Args: { p_section: string; s: string }; Returns: string[] }
      comment_on_document: {
        Args: { p_anchor?: Json; p_body: string; p_document: string; p_parent?: string }
        Returns: string
      }
      commit_document_identity: {
        Args: {
          p_admission_normalized: string
          p_class_level_id: string
          p_commit_key: string
          p_division: string
          p_document_id: string
          p_fields: Json
          p_mode: string
          p_school_id: string
          p_student_id: string
        }
        Returns: Json
      }
      // Rahat's server only (the service role).
      complete_signed_copy: {
        Args: { p_copy: string; p_file: string }
        Returns: undefined
      }
      // Rahat's server only (the service role).
      complete_signing: {
        Args: { p_file: string; p_signing: string }
        Returns: undefined
      }
      confirm_cover: { Args: { p_items: Json; p_school: string }; Returns: string[] }
      confirm_entry_twins: { Args: { p_application_ids: string[] }; Returns: string }
      consent_paper_form: {
        Args: { p_student: string }
        Returns: {
          contact: Json
          people: Json
          school_name: string
          student_name: string
        }[]
      }
      consent_paper_school: { Args: { p_student: string }; Returns: string }
      consent_words: {
        Args: Record<PropertyKey, never>
        Returns: {
          language: string
          revision: number
          version: number
          words: Json
        }[]
      }
      correct_last_day: {
        Args: { p_from: string; p_on: string; p_student: string; p_why: string }
        Returns: Json
      }
      correct_memory: {
        Args: { p_about_on?: string; p_body: string; p_due_on?: string; p_entry: string; p_key: string }
        Returns: string
      }
      correct_record_note: {
        Args: { p_about_on?: string; p_body: string; p_key: string; p_note: string }
        Returns: string
      }
      // Called only inside staff_leaving_stands() (no grant to anyone).
      cover_arrangers_on:
        | { Args: { p_day: string; p_school: string; p_section: string }; Returns: string[] }
        | { Args: { p_day: string; p_leaver: string; p_school: string; p_section: string }; Returns: string[] }
      create_document: {
        Args: {
          p_body?: Json
          p_file_id?: string
          p_is_template?: boolean
          p_kind: string
          p_school_id: string
          p_title: string
        }
        Returns: string
      }
      create_document_from_layout: {
        Args: {
          p_body: Json
          p_layout: string
          p_school_id: string
          // Kept by hand as nullable: a document that names no child (a
          // circular) is made for none (migration 20261103120000).
          p_student: string | null
          p_title: string
        }
        Returns: string
      }
      create_staff_letter: {
        Args: { p_body: Json; p_school_id: string; p_staff: string; p_title: string }
        Returns: string
      }
      decide_admission_application: {
        Args: { p_application_id: string; p_from: string; p_note?: string; p_to: string }
        Returns: string
      }
      decide_entry_claim: {
        Args: {
          p_band?: string
          p_claim_id: string
          p_note?: string
          p_reason?: string
          p_seen: string
          p_status: string
        }
        Returns: string
      }
      decide_emergency_pay: { Args: { p_absence: string; p_paid: boolean }; Returns: undefined }
      correct_emergency_pay: { Args: { p_absence: string; p_paid: boolean }; Returns: undefined }
      family_last_asked: { Args: { p_student: string }; Returns: string }
      family_last_day: { Args: { p_user: string; s: string }; Returns: string }
      family_leaver_access_days: { Args: { s: string }; Returns: number }
      family_leaver_due: { Args: { p_user: string; s: string }; Returns: boolean }
      family_window_open: { Args: { s: string; stu: string }; Returns: boolean }
      families_consent: {
        Args: { p_school: string }
        Returns: {
          children: string[]
          not_agreed: string[]
          section_id: string | null
          waiting: string[]
        }[]
      }
      families_not_confirmed: {
        Args: { p_school: string }
        Returns: {
          children: string[]
          not_confirmed: string[]
          section_id: string | null
        }[]
      }
      family_ask_name: {
        Args: { p_school: string }
        Returns: string
      }
      family_change_detail: {
        Args: {
          p_field: string
          p_guardian?: string | null
          p_student: string
          p_value: string | null
          p_who: string
        }
        Returns: undefined
      }
      family_change_health: {
        Args: {
          p_field: string
          p_student: string
          p_value: string | null
          p_who: string
        }
        Returns: undefined
      }
      family_changes_to_tell_me: {
        Args: { p_since: string }
        Returns: {
          changed_at: string
          changed_by_name: string
          changed_by_relation: string | null
          field: string
          id: string
          new_value: string | null
          old_value: string | null
          school_id: string
          student_id: string
          student_name: string
          told_as: string
        }[]
      }
      family_child_health: {
        Args: { p_student: string }
        Returns: {
          allergies: string | null
          blood_group: string | null
          conditions: string | null
          medicines: string | null
        }[]
      }
      family_clear_contact_email: {
        Args: { p_student: string; p_who: string }
        Returns: undefined
      }
      family_confirm_details: {
        Args: { p_asks_seen?: string; p_student: string; p_who: string }
        Returns: string
      }
      family_confirm_reader: {
        Args: { p_student: string }
        Returns: boolean
      }
      family_confirm_state: {
        Args: { p_leave_out?: string; p_student: string }
        Returns: {
          confirmed_at: string | null
          confirmed_by_name: string | null
          confirmed_by_relation: string | null
          needed_since: string | null
          reason: string | null
        }[]
      }
      // The consent functions' own (no grant to anyone; 20261225030000).
      family_consent_contact: {
        Args: { p_school: string }
        Returns: Json
      }
      family_consent_may_sign: {
        Args: { p_guardian: string; p_student: string }
        Returns: boolean
      }
      family_consent_on_rahat: {
        Args: { p_student: string }
        Returns: {
          agreed: boolean
          answered_at: string
          guardian_id: string | null
          id: string
          language: string
          parent_name: string
          relation: string | null
          revision: number
          said_adult: boolean
          school_id: string
          shown: Json
          sign_in_of: string | null
          student_id: string
          user_id: string | null
          version: number
        }[]
        SetofOptions: {
          from: "*"
          to: "family_consent_answers"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      family_consent_own: {
        Args: { p_student: string; p_user: string }
        Returns: {
          agreed: boolean
          answer_id: string
          answered_at: string
          guardian_id: string | null
          parent_name: string
          relation: string | null
          signed_on: string | null
          user_id: string | null
          version: number
        }[]
      }
      family_consent_school: {
        Args: { p_student: string }
        Returns: string | null
      }
      family_consent_speaks_for: {
        Args: { p_guardian: string; p_student: string; p_user: string }
        Returns: boolean
      }
      family_consent_standing: {
        Args: { p_student: string }
        Returns: {
          agreed: boolean
          answer_id: string
          answered_at: string
          guardian_id: string | null
          parent_name: string
          relation: string | null
          signed_on: string | null
          user_id: string | null
          version: number
        }[]
      }
      family_consent_version: {
        Args: Record<PropertyKey, never>
        Returns: number | null
      }
      family_contact_email: {
        Args: { p_school: string; p_user: string }
        Returns: string
      }
      family_detail_check_open: {
        Args: { p_asked_at: string; p_field: string; p_student: string }
        Returns: boolean
      }
      family_email_code_check: {
        Args: { p_code: string; p_student: string; p_user: string; p_who: string }
        Returns: {
          email: string | null
          outcome: string
        }[]
      }
      family_email_code_make: {
        Args: {
          p_code_hash: string
          p_code_id: string
          p_email: string
          p_student: string
          p_user: string
        }
        Returns: string
      }
      // Called only inside ask_families_before_forms() (no grant to anyone).
      family_forms_due: {
        Args: { p_today: string }
        Returns: {
          form: string
          reason: string
          school_id: string
          student_id: string
        }[]
      }
      family_own_row: {
        Args: { p_student: string; p_user: string }
        Returns: {
          full_name: string
          guardian_id: string
          relation: string | null
          school_id: string
        }[]
      }
      family_session_since: {
        Args: { p_school: string }
        Returns: string
      }
      family_set_emergency_contact: {
        Args: {
          p_full_name: string | null
          p_phone: string | null
          p_position: number
          p_relation: string | null
          p_student: string
          p_who: string
        }
        Returns: undefined
      }
      family_word_counts: {
        Args: { p_student: string; p_user: string }
        Returns: boolean
      }
      family_who: {
        Args: { p_student: string; p_user: string; p_who: string }
        Returns: {
          full_name: string
          relation: string | null
        }[]
      }
      handed_over_periods: {
        Args: { p_from: string; p_school: string; p_to: string }
        Returns: {
          ended_on: string | null
          from_on: string
          id: string
          leave_staff_id: string
          lesson_ids: string[]
          teaching_group_id: string
          to_on: string
        }[]
      }
      leave_corrections_after_pay: {
        Args: { p_school: string; p_since: string }
        Returns: {
          absence_id: string
          corrected_at: string
          corrector_name: string | null
          ends_on: string
          month: string
          pay: string
          staff_id: string
          staff_name: string
          starts_on: string
        }[]
      }
      decide_leave: { Args: { p_approve: boolean; p_leave: string; p_reason: string | null; p_unpaid?: boolean }; Returns: undefined }
      decline_request: {
        Args: { p_reason: string; p_request_id: string; p_words?: string }
        Returns: undefined
      }
      delete_document: { Args: { p_document: string }; Returns: undefined }
      delete_homework: { Args: { p_homework: string }; Returns: undefined }
      delete_remark: { Args: { p_remark: string }; Returns: undefined }
      delete_test: { Args: { p_test: string }; Returns: number }
      // Called only inside department_gives() (no grant to anyone); kept by
      // hand as nullable: a department that carries no access has no code.
      department_access_code: { Args: { p_key: string }; Returns: string | null }
      // Kept by hand as nullable: no access, or not current staff, gives no
      // answer (migration 20261101200000).
      department_first_empty_day: { Args: { p_department: string }; Returns: string | null }
      department_for_work: { Args: { p_department: string; s: string }; Returns: string }
      // Called only inside my_abilities() and pay_office_today() (no grant to anyone).
      department_gives: { Args: { p_code: string; p_staff: string; s: string }; Returns: boolean }
      department_must_stay_staffed: { Args: { p_department: string }; Returns: undefined }
      department_people_today: { Args: { p_department: string; s: string }; Returns: string[] }
      department_readers_today: { Args: { p_department: string; s: string }; Returns: string[] }
      department_request_row: {
        Args: { p_request_id: string }
        Returns: {
          accepted_at: string | null
          accepted_by: string | null
          claimed_at: string | null
          claimed_by: string | null
          current: boolean
          department_id: string | null
          first_reply_at: string | null
          handed_at: string | null
          id: string
          job_id: string | null
          kind: string
          label: string | null
          moved_at: string | null
          moved_reason: string | null
          name: string
          reached_at: string
          request_id: string
          school_id: string
          staff_id: string | null
          student_id: string | null
          via: string
          via_section_id: string | null
          via_teaching_group_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "request_recipients"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      // Kept by hand as nullable: a department with nothing open has no
      // oldest item; Postgres records no nullability for a RETURNS TABLE column.
      department_work_counts: {
        Args: { s: string }
        Returns: {
          department_id: string
          oldest_since: string | null
          open_count: number
          unhandled_count: number
        }[]
      }
      // Empty for anyone who is not the school's principal or admin. Kept by hand:
      // stopped_at, switched_at and switched_by_name are null until a mark or a press.
      direct_sending_now: {
        Args: { p_school: string }
        Returns: {
          open: boolean
          stopped_at: string | null
          switched_at: string | null
          switched_by_name: string | null
          switched_on: boolean
        }[]
      }
      // Called only inside the direct-sending functions (no grant to anyone).
      // Kept by hand: null while no send was marked "Shouldn't have gone".
      direct_sending_stopped_at: { Args: { s: string }; Returns: string | null }
      // Called only inside the direct-sending functions (no grant to anyone).
      direct_sending_switched_on: { Args: { s: string }; Returns: boolean }
      document_access: { Args: { p_document: string }; Returns: string | null }
      // Rahat's server only (the service role).
      documents_claim_unused_uploads: {
        Args: { p_limit?: number }
        Returns: {
          file_id: string
          storage_path: string
        }[]
      }
      // Called only inside the documents functions (no grant to anyone).
      documents_file_in_use: { Args: { p_file: string }; Returns: boolean }
      // Called only inside the documents functions (no grant to anyone).
      documents_fingerprint: { Args: { p_body: Json }; Returns: string }
      documents_follow_parts: { Args: { p_limit: number }; Returns: number }
      documents_follow_parts_on: { Args: { p_limit: number; p_today: string }; Returns: number }
      // Called only inside the documents functions (no grant to anyone).
      documents_for_change: {
        Args: { p_document: string; p_need: string }
        Returns: {
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          file_id: string | null
          id: string
          is_template: boolean
          kind: string
          layout_id: string | null
          locked_by: string | null
          locked_until: string | null
          owner_id: string
          school_id: string
          staff_id: string | null
          student_id: string | null
          title: string
          updated_at: string
          version_no: number
        }
        SetofOptions: {
          from: "*"
          to: "workspace_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      // Called only inside the documents functions (no grant to anyone).
      documents_is_sheet_body: { Args: { p_body: Json }; Returns: boolean }
      // Called only inside the documents functions (no grant to anyone).
      documents_is_slides_body: { Args: { p_body: Json }; Returns: boolean }
      documents_issue_code: { Args: { p_about_staff: boolean; p_kind: string }; Returns: string }
      // Called only inside the documents functions (no grant to anyone).
      documents_keep_deck_pictures: {
        Args: { p_body: Json; p_document: string; p_school_id: string }
        Returns: undefined
      }
      documents_kind_code: { Args: { p_kind: string }; Returns: string }
      // p_student kept by hand as nullable: empty asks about a school-wide document.
      documents_kinds_i_issue: { Args: { p_student: string | null; s: string }; Returns: string[] }
      // Called only inside the documents functions (no grant to anyone).
      documents_layout_body_ok: { Args: { p_body: Json; p_unplaced: Json }; Returns: boolean }
      // p_student kept by hand as nullable: empty asks about a school-wide document.
      documents_may_issue: { Args: { p_student: string | null; s: string }; Returns: boolean }
      // p_student kept by hand as nullable: empty asks about a school-wide document or a member of staff.
      documents_may_issue_kind: {
        Args: { p_about_staff: boolean; p_kind: string; p_student: string | null; s: string }
        Returns: boolean
      }
      documents_pass_on_leavers_on: { Args: { p_limit: number; p_today: string }; Returns: number }
      // Rahat's server only (the service role).
      documents_purge_deleted: { Args: { p_limit?: number }; Returns: number }
      // Called only inside the documents functions (no grant to anyone).
      documents_staff_check: { Args: { s: string }; Returns: string }
      // Rahat's server only (the service role).
      documents_unrecorded_uploads: { Args: { p_limit?: number }; Returns: string[] }
      documents_uploads_erased: { Args: { p_files: string[] }; Returns: number }
      draw_club_round: { Args: { p_round: string }; Returns: boolean }
      drop_file_piece: {
        Args: { p_drop?: boolean; p_piece: string; p_school: string }
        Returns: undefined
      }
      drop_file_piece_on: {
        Args: { p_drop: boolean; p_piece: string; p_school: string; p_today: string; p_user: string }
        Returns: undefined
      }
      early_collection_in_error: {
        Args: { p_collection: string }
        Returns: undefined
      }
      early_collections_to_tell_me: {
        Args: { p_since: string }
        Returns: {
          collected_at: string
          collector_name: string
          collector_relation: string | null
          id: string
          in_error_at: string | null
          school_id: string
          section_id: string
          student_id: string
          student_name: string
        }[]
      }
      end_enrollment: {
        Args: { p_enrollment_id: string; p_on: string; p_status: string }
        Returns: undefined
      }
      end_rahat_team_member: { Args: { p_user: string }; Returns: boolean }
      end_entry_offer: {
        Args: { p_application_id: string; p_claim_kind?: string; p_note?: string; p_reason: string }
        Returns: string[]
      }
      end_student_group_places: { Args: { p_group: string; p_student: string }; Returns: undefined }
      enter_admission_in_error: {
        Args: { p_note?: string; p_student_id: string }
        Returns: Json
      }
      entry_block_members: {
        Args: {
          p_class_level_id: string
          p_kind: string
          p_points: number
          p_scheme_id: string
          p_seat_group: string
        }
        Returns: {
          application_id: string
          unit: string
        }[]
      }
      entry_draw_members: {
        Args: { p_draw_id: string }
        Returns: {
          application_id: string
          unit: string
        }[]
      }
      entry_level_offers: {
        Args: { p_school_id: string }
        Returns: {
          closing: string
          first_list: string
          forms_close: string
          forms_open: string
          name: string
          scheme_id: string
          session_id: string
          stage: string
          starts_on: string
        }[]
      }
      entry_offer_state: { Args: { p_application_id: string }; Returns: Json }
      entry_list_next_round: {
        Args: { p_class_level_id: string; p_scheme_id: string }
        Returns: string
      }
      entry_list_round_day: { Args: { p_round: string; p_scheme_id: string }; Returns: string }
      entry_public_lists: { Args: { p_slug: string }; Returns: Json }
      entry_list_compute: {
        Args: { p_class_level_id: string; p_scheme_id: string }
        Returns: {
          application_id: string
          applied_group: string
          breakdown: Json
          outcome: string
          place: number | null
          points: number
          seat_group: string
          twin_set: string | null
        }[]
      }
      family_medical_visits: {
        Args: { p_student: string }
        Returns: {
          came_at: string
          details: string | null
          given: string | null
          id: string
          in_error_at: string | null
          left_at: string | null
          outcome: string | null
          reason: string | null
          reason_kept_back: boolean
          written_by_name: string
        }[]
      }
      family_notice_items: {
        Args: Record<PropertyKey, never>
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          asks_file: string | null
          copy_completed_at: string | null
          copy_id: string | null
          copy_path: string | null
          done_at: string | null
          due_on: string | null
          families_sign: number | null
          file_given_at: string | null
          issue_id: string | null
          issue_number: string | null
          issue_path: string | null
          issue_title: string | null
          notice_id: string
          paper_answer: string | null
          paper_at: string | null
          school_id: string
          signatures_done: number
          student_id: string
          title: string
          withdrawn: boolean
        }[]
      }
      family_quiet_hours: {
        Args: { p_school_id: string }
        // Kept by hand as nullable: no value when the school kept Rahat's hours.
        Returns: Json | null
      }
      // Kept by hand: null while no review is due or one is in flight.
      feedback_review_fortnight: { Args: Record<PropertyKey, never>; Returns: Json }
      feedback_review_save: {
        Args: { p_input: number; p_model: string; p_output: number; p_review: string; p_thought: Json }
        Returns: number
      }
      // Called only inside the review's functions (no grant to anyone).
      fee_child_months: {
        Args: { p_session: string; s: string; stu: string }
        Returns: {
          amount: number
          choice: string
          concession: number
          due: number
          due_on: string
          head: string
          head_id: string
          month: string
          paid: number
          waiting: number
        }[]
      }
      fee_child_readable: { Args: { s: string; stu: string }; Returns: boolean }
      fee_family_links: {
        Args: { s: string }
        Returns: {
          guardian_id: string
          student_id: string
        }[]
      }
      fee_leavers: {
        Args: { s: string }
        Returns: {
          last_day: string
          student_id: string
        }[]
      }
      fee_months_of: {
        Args: { p_session: string; s: string; stu: string }
        Returns: {
          amount: number
          choice: string
          concession: number
          due: number
          due_on: string
          head: string
          head_id: string
          month: string
          sort_order: number
        }[]
      }
      fee_school_months: {
        Args: { p_session: string; s: string }
        Returns: {
          due: number
          due_on: string
          month: string
          paid: number
          student_id: string
          waiting: number
        }[]
      }
      // Called only inside record_feedback_picture() (no grant to anyone).
      feedback_picture_last_day: { Args: { p_days: number; p_sent_at: string }; Returns: string }
      feedback_pictures_erased: { Args: { p_pieces: string[] }; Returns: number }
      feedback_pictures_to_open: {
        Args: { p_pieces: string[] }
        Returns: {
          feedback_id: string
          last_day: string
          storage_path: string
        }[]
      }
      feedback_piece_view: { Args: { p_piece: string }; Returns: Json }
      // Called only inside the review's functions (no grant to anyone).
      feedback_review_set_aside: {
        Args: { p_review: Database["public"]["Tables"]["feedback_reviews"]["Row"] }
        Returns: string
      }
      // Called only inside the review's functions (no grant to anyone).
      feedback_sender: {
        Args: { p_piece: string }
        Returns: { gone: boolean; name: string; role: string }[]
      }
      // Called only inside the review's functions (no grant to anyone).
      feedback_team_only: { Args: Record<PropertyKey, never>; Returns: undefined }
      fees_cancel_payment: {
        Args: { p_code_hash: string; p_note: string; p_on: string; p_payment: string; p_status: string }
        Returns: {
          id: string
          issued_on: string
          number: string
        }[]
      }
      fees_earlier_sessions: {
        Args: { s: string }
        Returns: {
          name: string
          session_id: string
          starts_on: string
        }[]
      }
      fees_child_earlier_sessions: {
        Args: { s: string; stu: string }
        Returns: {
          name: string
          session_id: string
          starts_on: string
        }[]
      }
      fees_child_session: {
        Args: { s: string; stu: string }
        Returns: {
          name: string
          session_id: string
        }[]
      }
      fees_claim_not_received: { Args: { p_claim: string; p_note: string | null }; Returns: undefined }
      fees_claim_payment: {
        Args: {
          p_lines: Json
          p_paid_on: string
          p_reference: string
          p_school: string
          p_session: string
          p_student: string
          p_way: string
        }
        Returns: {
          claim_id: string
          note: string
        }[]
      }
      fees_class_teacher_today: { Args: { s: string; stu: string }; Returns: boolean }
      fees_confirm_claim: {
        Args: { p_claim: string; p_code_hash: string; p_received_on: string | null }
        Returns: {
          issued_on: string
          number: string
          payment_id: string
          receipt_id: string
        }[]
      }
      fees_issue_shown: { Args: { p_issue: string }; Returns: undefined }
      fees_issue_start: {
        Args: { p_code_hash: string; p_kind: string; p_replaces: string; p_school: string; p_student: string; p_title: string }
        Returns: {
          id: string
          issued_on: string
          number: string
        }[]
      }
      fees_make_tax_certificate: {
        Args: { p_code_hash: string; p_school: string; p_student: string; p_year: number }
        Returns: {
          id: string
          is_new: boolean
          issued_on: string
          number: string
        }[]
      }
      fees_on: { Args: { s: string }; Returns: boolean }
      fees_paid_of: {
        Args: { p_session: string; s: string; stu: string }
        Returns: {
          head_id: string
          month: string
          paid: number
        }[]
      }
      fees_pay_note: { Args: { p_months: string[]; s: string; stu: string }; Returns: string | null }
      // Kept by hand: a way switched off carries none of its details for a family.
      fees_pay_ways: {
        Args: { p_student?: string | null; s: string }
        Returns: {
          bank_account: string | null
          bank_holder: string | null
          bank_ifsc: string | null
          bank_name: string | null
          bank_on: boolean
          upi_id: string | null
          upi_merchant_code: string | null
          upi_name: string | null
          upi_on: boolean
        }[]
      }
      fees_print_again: {
        Args: { p_code_hash: string; p_payment: string }
        Returns: {
          id: string
          issued_on: string
          kind: string
          number: string
        }[]
      }
      fees_receipt_data: { Args: { p_issue: string }; Returns: Json }
      fees_record_payment: {
        Args: {
          p_code_hash: string
          p_lines: Json
          p_payer: string
          p_received_on: string
          p_reference: string
          p_school: string
          p_session: string
          p_student: string
          p_way: string
        }
        Returns: {
          issued_on: string
          number: string
          payment_id: string
          receipt_id: string
        }[]
      }
      fees_set_pay_ways: {
        Args: {
          p_bank_account: string | null
          p_bank_holder: string | null
          p_bank_ifsc: string | null
          p_bank_name: string | null
          p_bank_on: boolean
          p_school: string
          p_upi_id: string | null
          p_upi_merchant_code: string | null
          p_upi_name: string | null
          p_upi_on: boolean
        }
        Returns: undefined
      }
      fees_tax_certificate_data: { Args: { p_issue: string }; Returns: Json }
      // Kept by hand: a year with no printed certificate carries none of its
      // details; Postgres records no nullability for a RETURNS TABLE column.
      fees_tax_years: {
        Args: { s: string; stu: string }
        Returns: {
          counted: number
          issue_id: string | null
          issued_on: string | null
          number: string | null
          paid_to: string | null
          stands: boolean | null
          state: string
          tax_year: number
          total: number | null
          unsaid: string[]
        }[]
      }
      file_excerpt_from: {
        Args: { p_document: string }
        Returns: { file_title: string; label: string; leaver_name: string; reason: string }[]
      }
      file_readable: { Args: { p_file: string }; Returns: boolean }
      // Kept by hand: holder_name is null for a part nobody takes yet.
      file_parts_for: {
        Args: { p_leaver: string; p_school: string }
        Returns: {
          holder_name: string | null
          label: string
          part: string
          ref: string
        }[]
      }
      file_parts_on: {
        Args: { p_leaver: string; p_school: string; p_today: string; p_user: string }
        Returns: {
          holder_name: string
          label: string
          part: string
          ref: string
        }[]
      }
      // Kept by hand as nullable: a file Rahat has not read yet has no part, holder or answer; a not-sure file
      // has no part, and a file sorted to a part she no longer holds has no label.
      file_sort_for: {
        Args: { p_leaver: string; p_school: string }
        Returns: {
          by: string | null
          can_change: boolean
          document_id: string
          holder_id: string | null
          holder_name: string | null
          kind: string
          label: string | null
          part: string | null
          passed: boolean
          pieces: Json
          reason: string
          ref: string | null
          sorted_at: string | null
          title: string
          unsure: string | null
        }[]
      }
      file_sort_on: {
        Args: { p_leaver: string; p_school: string; p_today: string; p_user: string }
        Returns: {
          by: string
          can_change: boolean
          document_id: string
          holder_id: string
          holder_name: string
          kind: string
          label: string
          part: string
          passed: boolean
          pieces: Json
          reason: string
          ref: string
          sorted_at: string
          title: string
          unsure: string
        }[]
      }
      files_receiver_choices: { Args: { p_school: string; p_staff: string }; Returns: string[] }
      // Rahat's server only (the service role).
      finish_issue: { Args: { p_file: string; p_issue: string }; Returns: undefined }
      finish_medical_visit: {
        Args: {
          p_given: string | null
          p_left_at: string | null
          p_outcome: string
          p_visit: string
        }
        Returns: undefined
      }
      first_school_day_from: { Args: { p_day: string; s: string }; Returns: string }
      fit_reading_failed: { Args: { p_read_at?: string; p_request: string; p_run: string }; Returns: string }
      // Kept by hand: p_rule is null when the request goes against none of the three protective rules, p_words when Rahat wrote nothing.
      fit_request_read: {
        Args: { p_cards: string[]; p_read_at?: string; p_request: string; p_rule: string | null; p_run: string; p_words: string | null }
        Returns: string
      }
      forget_everything: { Args: { p_school_id: string }; Returns: undefined }
      forget_habit: { Args: { p_habit_key: string; p_school_id: string }; Returns: undefined }
      forget_memory: { Args: { p_entry: string }; Returns: string[] }
      grade_bands_ok: { Args: { p_bands: Json }; Returns: boolean }
      give_child_leave_reason: {
        Args: { p_leave: string; p_note?: string | null; p_reason: string }
        Returns: undefined
      }
      // Kept by hand: the line and the day are optional.
      give_house_points: {
        Args: { p_key: string; p_on?: string | null; p_points: Json; p_reason?: string | null; p_school: string }
        Returns: number
      }
      // Kept by hand: the note is optional.
      give_leaving_notice: {
        Args: { p_key: string; p_last_day: string; p_note: string | null; p_school: string }
        Returns: string
      }
      give_notice_file: {
        Args: { p_file: string; p_notice: string; p_student: string }
        Returns: string
      }
      groups_i_mark: { Args: Record<PropertyKey, never>; Returns: string[] }
      groups_i_may_mark: { Args: Record<PropertyKey, never>; Returns: string[] }
      groups_i_may_mark_among: { Args: { p_groups: string[] }; Returns: string[] }
      groups_i_see_published: { Args: Record<PropertyKey, never>; Returns: string[] }
      groups_i_set_homework: { Args: Record<PropertyKey, never>; Returns: string[] }
      groups_i_teach: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Nothing in TypeScript calls it: it exists so guardians_select_parent
      // can ask about student_guardians without two parent policies reading
      // each other's table and recursing (migration 20260806120000).
      guardian_has_confirmed_link: { Args: { gdn: string; sch: string }; Returns: boolean }
      guardians_in_scope: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Called only inside the habits functions (no grant to anyone).
      habits_away_day: { Args: { d: string; s: string }; Returns: boolean }
      // Called only inside the habits functions (no grant to anyone).
      habits_found: { Args: { p_school: string; p_user: string; p_window: string[] }; Returns: Json }
      // Called only inside the habits functions (no grant to anyone).
      habits_guess_scores: {
        Args: { p_found: Json; p_night: string; p_school: string; p_scores: Json; p_user: string }
        Returns: Json
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_key_check: { Args: { p_key: string }; Returns: undefined }
      // Called only inside the habits functions (no grant to anyone).
      habits_link_scores: {
        Args: { p_habits: Json; p_night: string; p_school: string; p_user: string }
        Returns: Json
      }
      // Rahat's clock only (service_role), lib/habits/clock.ts.
      habits_nightly: { Args: { p_max?: number; p_now?: string; p_until?: string }; Returns: Json }
      // Called only inside the habits functions (no grant to anyone).
      habits_own_in_force: {
        Args: { p_id: string; p_kinds: string[] }
        Returns: {
          because: string | null
          ended_at: string | null
          ended_by: string | null
          id: string
          key: string
          kind: string
          school_id: string
          started_at: string
          user_id: string
          value: NonNullable<Json>
        }
        SetofOptions: {
          from: "*"
          to: "habit_arrangement"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_offer_routines: {
        Args: { p_night: string; p_school: string; p_shown: Json; p_user: string }
        Returns: undefined
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_passes: { Args: { p_score: Json; p_strict: boolean }; Returns: boolean }
      // Called only inside the habits functions (no grant to anyone).
      habits_routine_signatures: { Args: { p_night: string; p_school: string; p_user: string }; Returns: string[] }
      // Called only inside the habits functions (no grant to anyone).
      habits_routines: {
        Args: { p_away: boolean; p_night: string; p_prev: Json; p_school: string; p_user: string; p_window: string[] }
        Returns: Json
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_routines_found: { Args: { p_days: Json; p_window: string[] }; Returns: Json }
      // Called only inside the habits functions (no grant to anyone).
      habits_skill_tools: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Called only inside the habits functions (no grant to anyone).
      habits_screen_check: { Args: { p_screen: string }; Returns: undefined }
      // Called only inside the habits functions (no grant to anyone).
      habits_staff_check: { Args: { s: string }; Returns: string }
      // Called only inside the habits functions (no grant to anyone).
      habits_subject_check: { Args: { p_id: string; p_kind: string; s: string }; Returns: undefined }
      // Called only inside the habits functions (no grant to anyone).
      habits_suggest_links: {
        Args: { p_habits: Json; p_links: Json; p_night: string; p_school: string; p_user: string }
        Returns: undefined
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_summarise: { Args: { p_night: string; p_school: string; p_user: string }; Returns: boolean }
      // Called only inside the habits functions (no grant to anyone).
      habits_switch_guesses: {
        Args: { p_habits: Json; p_night: string; p_school: string; p_scores: Json; p_user: string }
        Returns: undefined
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_tally: {
        Args: { p_night: string; p_occasions: number; p_recency: number; p_right: number; p_score: Json }
        Returns: Json
      }
      // Called only inside the habits functions (no grant to anyone).
      habits_window: { Args: { p_night: string; p_school: string; p_user: string }; Returns: string[] }
      hand_in_homework: { Args: { p_files: string[]; p_homework: string; p_shown: string[]; p_student: string }; Returns: boolean }
      hand_on_admin_account: {
        Args: { p_email: string; p_name: string; p_school: string; p_staff: string }
        Returns: Json
      }
      hand_over_documents: {
        Args: { p_from_user: string; p_school_id: string; p_to_user: string }
        Returns: number
      }
      hand_request: { Args: { p_request_id: string; p_to_staff_id: string }; Returns: undefined }
      // Kept by hand as nullable: a test may have no day yet and need not be published or shared.
      handover_class_tests: {
        Args: { p_group: string; p_leaver: string; p_school: string }
        Returns: {
          absent: number
          conducted_on: string | null
          id: string
          marked: number
          name: string
          published_at: string | null
          shared_at: string | null
          total: number
        }[]
      }
      // Kept by hand as nullable, as handover_class_tests. Called only inside handover_class_tests() (no grant to anyone).
      handover_class_tests_on: {
        Args: { p_group: string; p_leaver: string; p_school: string; p_today: string; p_user: string }
        Returns: {
          absent: number
          conducted_on: string | null
          id: string
          marked: number
          name: string
          published_at: string | null
          shared_at: string | null
          total: number
        }[]
      }
      // Kept by hand: passed_to is null for a passed file whose document is gone and whose receiver's account was removed.
      handover_files: {
        Args: { p_leaver: string; p_school: string }
        Returns: { document_id: string; passed_at: string; passed_to: string | null }[]
      }
      // Kept by hand as nullable: a part nobody has taken has no holder, day or note.
      handover_package: {
        Args: { p_leaver: string; p_school: string }
        Returns: {
          dept_id: string | null
          holder_id: string | null
          holder_name: string | null
          note: string | null
          noted_at: string | null
          opens_on: string | null
          part: string
          ref: string
        }[]
      }
      // Called only inside handover_package(), my_handovers_on() and write_handover_note_on() (no grant to anyone).
      handover_parts_on: {
        Args: { p_leaver: string; p_school: string; p_today: string; p_user: string }
        Returns: {
          dept_id: string | null
          holder_id: string | null
          holder_name: string | null
          note: string | null
          noted_at: string | null
          opens_on: string | null
          part: string
          ref: string
        }[]
      }
      handover_section_tests: {
        Args: { p_leaver: string; p_school: string; p_section: string }
        Returns: { held: number; published: number; teaching_group_id: string; to_come: number }[]
      }
      // Called only inside handover_section_tests() (no grant to anyone).
      handover_section_tests_on: {
        Args: { p_leaver: string; p_school: string; p_section: string; p_today: string; p_user: string }
        Returns: { held: number; published: number; teaching_group_id: string; to_come: number }[]
      }
      has_ability: { Args: { p_code: string; s: string }; Returns: boolean }
      has_role: { Args: { roles: string[]; s: string }; Returns: boolean }
      heads_department_today: { Args: { p_department: string; p_staff: string; s: string }; Returns: boolean }
      holds_ability: { Args: { p_code: string; s: string }; Returns: boolean }
      house_points_this_year: { Args: { p_house: string }; Returns: number }
      house_points_totals: { Args: { p_school: string }; Returns: { group_id: string; points: number }[] }
      // Kept by hand: the row with no house counts the children who have none
      // yet; Postgres records no nullability for a RETURNS TABLE column.
      houses_by_section: {
        Args: { p_school: string }
        Returns: {
          children: number
          group_id: string | null
          section_id: string
        }[]
      }
      homework_class: {
        Args: { p_homework: string }
        Returns: {
          full_name: string
          // Kept by hand as nullable, as is roll_no: most children carry none.
          not_done_at: string | null
          roll_no: string | null
          student_id: string
        }[]
      }
      homework_class_handed_in: {
        Args: { p_homework: string }
        Returns: {
          // Kept by hand as nullable: work handed in once carries none.
          changed_at: string | null
          files: Json
          handed_in_at: string
          student_id: string
        }[]
      }
      homework_due_day_open: { Args: { p_day: string; p_group: string }; Returns: boolean }
      homework_file: {
        Args: { p_file: string; p_student?: string }
        Returns: {
          content_type: string
          original_name: string
          storage_path: string
        }[]
      }
      // Called only inside parent_child_homework() and child_homework() (no grant to anyone).
      homework_for_child: {
        Args: { p_school: string; p_student: string }
        Returns: {
          body: string
          // Kept by hand as nullable: a piece never changed carries none.
          changed_at: string | null
          due_on: string
          files: Json
          homework_id: string
          // Kept by hand as nullable: a child who did it carries none.
          not_done_at: string | null
          set_at: string
          set_by_name: string
          subject: string
          teaching_group_id: string
        }[]
      }
      homework_handed_in_file: {
        Args: { p_file: string; p_student?: string }
        Returns: {
          content_type: string
          original_name: string
          storage_path: string
        }[]
      }
      // Called only inside the three reads of handed-in work (no grant to anyone).
      homework_handed_in_of: {
        Args: { p_homework: string; p_student: string }
        Returns: {
          changed_at: string | null
          files: Json
          handed_in_at: string
        }[]
      }
      // Called only inside set_homework() and change_homework() (no grant to anyone).
      homework_has_children: { Args: { p_day: string; p_group: string }; Returns: boolean }
      // Called only inside mark_homework_not_done(), homework_class() and homework_for_child() (no grant to anyone).
      homework_is_childs: { Args: { p_due_on: string; p_group: string; p_school: string; p_student: string }; Returns: boolean }
      // Called only inside set_homework() and change_homework() (no grant to anyone).
      homework_keep_files: { Args: { p_files: string[]; p_homework: string; p_school: string }; Returns: boolean }
      // Called only inside the homework functions (no grant to anyone).
      homework_online: { Args: { p_school: string }; Returns: boolean }
      // Called only inside change_homework(), delete_homework() and mark_homework_not_done() (no grant to anyone).
      homework_to_change: {
        Args: { p_homework: string }
        Returns: {
          body: string
          changed_at: string | null
          changed_by: string | null
          created_at: string
          deleted_at: string | null
          deleted_by: string | null
          due_on: string
          id: string
          request_key: string
          school_id: string
          session_id: string
          set_by: string
          teaching_group_id: string
        }
        SetofOptions: {
          from: "*"
          to: "homework"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      i_admit_child: { Args: { p_student: string }; Returns: boolean }
      in_my_time: { Args: { p_at: string; s: string }; Returns: boolean }
      incoming_children_i_see_published: { Args: Record<PropertyKey, never>; Returns: string[] }
      // The published marks, tests and blanks of the children coming up to a
      // list of next year the signed-in person arranges; status and marks are
      // null for a blank ("No mark yet"). Postgres records no nullability for
      // a RETURNS TABLE column, so those three and term_id are kept by hand.
      incoming_published_marks_i_see: {
        Args: { p_students?: string[] }
        Returns: {
          conducted_on: string
          mark_id: string | null
          max_marks: number
          obtained_marks: number | null
          session_id: string
          status: string | null
          student_id: string
          subject_id: string
          teaching_group_id: string
          term_id: string | null
          test_id: string
          test_name: string
        }[]
      }
      is_admin: { Args: { s: string }; Returns: boolean }
      is_guardian_of: { Args: { s: string; stu: string }; Returns: boolean }
      is_member: { Args: { s: string }; Returns: boolean }
      is_rahat_team: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_school_staff: { Args: { s: string }; Returns: boolean }
      issue_requests_waiting: {
        Args: { p_school_id: string }
        Returns: {
          document_id: string
          id: string
          kind: string
          note: string | null
          sent_at: string
          sent_by: string | null
          student_id: string | null
          title: string
        }[]
      }
      issued_document_readable: { Args: { p_issue: string }; Returns: boolean }
      // The late-work helpers here are called only by requests_upkeep(); no role may call them.
      late_work_above: {
        Args: { p_asker: string; p_holder: string; p_request: string; s: string }
        Returns: { reached_as: string; staff_id: string }[]
      }
      // Kept by hand: holder_staff_id and holder_name are empty for a
      // department's work nobody is handling, department_name and
      // department_id for work to a person; Postgres records no "may be
      // empty" for a returned column.
      late_work_i_see: {
        Args: { s: string }
        Returns: {
          about_pay: boolean
          asker_kind: string
          asker_name: string
          department_id: string | null
          department_name: string | null
          holder_looks_after_salaries: boolean
          holder_name: string | null
          holder_staff_id: string | null
          kind: string
          late_from: string
          needed_by: string | null
          opens: boolean
          reached_as: string
          reached_at: string
          request_id: string
          school_days_late: number
          title: string
        }[]
      }
      late_work_principals: { Args: { p_asker: string; p_holder: string; s: string }; Returns: string[] }
      late_work_rank: { Args: { p_staff: string; s: string }; Returns: number }
      late_work_step_days: { Args: { s: string }; Returns: number }
      late_work_steps: { Args: { p_today: string }; Returns: number }
      leave_approvers: { Args: { p_day: string; p_school: string; p_staff: string }; Returns: string[] }
      leave_approvers_without: {
        Args: { p_day: string; p_leaver: string; p_school: string; p_staff: string }
        Returns: string[]
      }
      leave_back_today: { Args: { p_leave: string }; Returns: undefined }
      leave_balances: {
        Args: { p_day: string; p_school: string; p_staff: string }
        Returns: {
          allowance: string
          days_allowed: number | null
          days_left: number | null
          days_taken: number
          days_waiting: number
          leave_type_id: string
          name: string
          paid: boolean
          retired: boolean
          year_ends_on: string
          year_starts_on: string
        }[]
      }
      leave_counted_days: {
        Args: { p_from: string; p_school: string; p_staff: string | null; p_to: string }
        Returns: { amount: number; day: string; leave_id: string; leave_type_id: string; staff_id: string }[]
      }
      leave_day_counts: {
        Args: { p_counts: string; p_day: string; p_first: string; p_half: string | null; p_last: string; p_school: string }
        Returns: boolean
      }
      leave_days: {
        Args: { p_counts: string; p_from: string; p_half: string | null; p_school: string; p_to: string }
        Returns: number
      }
      leave_emergency_reports: {
        Args: { p_absences: string[] }
        Returns: { absence_id: string; period_ids: string[] | null; stands: boolean; last_on: string | null; came_back: boolean }[]
      }
      leave_end_absence: { Args: { p_absence: string; p_by: string }; Returns: undefined }
      leave_end_check: { Args: { p_id: string; p_me: string }; Returns: undefined }
      leave_give_freed_sick_days: {
        Args: { p_except: string | null; p_from: string; p_school: string; p_staff: string }
        Returns: undefined
      }
      leave_holidays_count_on: { Args: { p_day: string; p_school: string }; Returns: boolean }
      leave_holidays_of: {
        Args: { p_day: string; p_school: string }
        Returns: { counts: boolean; next_counts: boolean | null; next_from: string | null }[]
      }
      leave_make_absence: { Args: { p_by: string; p_leave: string }; Returns: string }
      leave_plan_end: { Args: { p_absence: string; p_back: string; p_by: string }; Returns: undefined }
      leave_settle_sick_days: {
        Args: { p_absence: string; p_from: string; p_to: string }
        Returns: undefined
      }
      leave_sick_day_target: {
        Args: { p_day: string; p_school: string; p_staff: string }
        Returns: number
      }
      leave_staff_classes: { Args: { p_day: string; p_school: string; p_staff: string }; Returns: string[] }
      leave_staff_departments: { Args: { p_day: string; p_school: string; p_staff: string }; Returns: string[] }
      leave_without_pay_days: {
        Args: { p_month: string; p_school: string }
        Returns: { days: number; staff_id: string }[]
      }
      leave_session_year: {
        Args: { p_day: string; p_school: string }
        Returns: Record<string, unknown>
      }
      leave_session_year_end: { Args: { p_school: string; p_starts: string }; Returns: string }
      leave_session_year_start: { Args: { p_day: string; p_school: string }; Returns: string }
      leave_year_allowance: {
        Args: { p_allowance: string; p_days: number; p_school: string; p_starts: string }
        Returns: number
      }
      leave_year_end: { Args: { p_school: string; p_starts: string }; Returns: string }
      leave_year_of: {
        Args: { p_day: string; p_school: string }
        Returns: {
          ends_on: string
          next_from: string
          next_month: number
          share: number
          starts_month: number
          starts_on: string
        }[]
      }
      leave_year_start: { Args: { p_day: string; p_school: string }; Returns: string }
      leaver_cards: {
        Args: { p_school: string }
        Returns: {
          left_on: string
          name: string | null
          reached_as: string
          reached_on: string
          staff_id: string
          things: number
        }[]
      }
      // Called only inside leaver_cards() (no grant to anyone).
      leaver_cards_on: {
        Args: { p_school: string; p_today: string; p_user: string }
        Returns: {
          left_on: string
          name: string | null
          reached_as: string
          reached_on: string
          staff_id: string
          things: number
        }[]
      }
      leaver_excerpt_body: { Args: { p_passage: string }; Returns: Json }
      leaver_file_is_sortable: {
        Args: { d: Database["public"]["Tables"]["workspace_documents"]["Row"] }
        Returns: boolean
      }
      leaver_file_sort_now: {
        Args: { p_leaver: string; p_school: string }
        Returns: {
          at: string
          by: string
          document_id: string
          part: string
          rahat_sort: string
          reason: string
          ref: string
          unsure: string
        }[]
      }
      leaver_files_admin_on: {
        Args: { p_school: string; p_today: string; p_user: string }
        Returns: boolean
      }
      leaver_files_receiver: { Args: { p_school: string; p_staff: string }; Returns: string }
      leaver_files_receiver_on:
        | { Args: { p_on: string; p_school: string; p_staff: string }; Returns: string }
        | {
            Args: { p_left: string; p_on: string; p_school: string; p_staff: string }
            Returns: string
          }
      // Kept by hand as nullable: an upload has no body, a Rahat document no stored file.
      leaver_files_to_sort: {
        Args: { p_limit: number }
        Returns: {
          body: Json | null
          content_type: string | null
          document_id: string
          kind: string
          leaver_id: string
          leaver_name: string
          parts: Json
          school_id: string
          storage_path: string | null
          title: string
          version_no: number
        }[]
      }
      leaver_files_to_sort_on: {
        Args: { p_limit: number; p_today: string }
        Returns: {
          body: Json
          content_type: string
          document_id: string
          kind: string
          leaver_id: string
          leaver_name: string
          parts: Json
          school_id: string
          storage_path: string
          title: string
          version_no: number
        }[]
      }
      // Kept by hand as nullable: each kind of row fills only its own columns.
      leaver_loose_ends: {
        Args: { p_school: string; p_staff: string }
        Returns: {
          dept_id: string | null
          group_id: string | null
          item: string
          on_day: string | null
          period_id: string | null
          ref: string | null
          title: string | null
        }[]
      }
      // Called only inside leaver_cards_on() and leaver_loose_ends() (no grant to anyone).
      leaver_loose_ends_on: {
        Args: { p_school: string; p_staff: string; p_today: string }
        Returns: {
          dept_id: string | null
          group_id: string | null
          item: string
          on_day: string | null
          period_id: string | null
          ref: string | null
          title: string | null
        }[]
      }
      leaver_office_requests: { Args: Record<PropertyKey, never>; Returns: string[] }
      leaver_part_holders_on: {
        Args: { p_day: string; p_leaver: string; p_school: string }
        Returns: {
          holder_id: string
          holder_name: string
          holder_user: string
          label: string
          part: string
          ref: string
        }[]
      }
      // Called only inside the last-day triggers (no grant to anyone).
      leaving_ended: {
        Args: {
          p_kind: string
          p_left: string
          p_row: string
          p_school: string
          p_staff: string
          p_to: string
          p_was: string
        }
        Returns: undefined
      }
      // Called only inside the admission's last-day trigger (no grant to anyone).
      left_child_leaves_groups: { Args: { p_on: string; p_school: string; p_student: string }; Returns: undefined }
      library_add_books: {
        Args: { p_rows: Json; p_school: string }
        Returns: {
          books_added: number
          copies_added: number
          copies_already: number
        }[]
      }
      library_admission_on: {
        Args: { p_day: string; p_student: string; s: string }
        Returns: {
          admitted_on: string
          class_level_id: string | null
          created_at: string
          entered_in_error_admission_no: string | null
          entered_in_error_at: string | null
          entered_in_error_by: string | null
          entered_in_error_note: string | null
          id: string
          leaving_reason: string | null
          left_on: string | null
          school_id: string
          student_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "student_admissions"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      library_borrower: {
        Args: { p_school: string; p_staff: string | null; p_student: string | null }
        Returns: {
          at_school: boolean
          books_at_once: number | null
          loan_days: number | null
          renewals: number | null
          times_late: number
        }[]
      }
      library_borrower_there: {
        Args: { p_day: string; p_staff: string; p_student: string; s: string }
        Returns: {
          left_on: string
        }[]
      }
      // Kept by hand as nullable: a book with no author, and the borrower who is
      // a child or a member of staff, with or without a last day.
      library_child_books: {
        Args: { p_school: string; p_student: string }
        Returns: {
          accession_no: string | null
          author: string | null
          days_late: number
          due_on: string
          issued_on: string
          late_fee_amount: number | null
          late_fee_charged: string | null
          late_fee_most: number | null
          late_fee_so_far: number
          loan_id: string
          title: string
          typed_on: string
        }[]
      }
      library_child_late_fees: {
        Args: { p_school: string; p_student: string }
        Returns: {
          accession_no: string | null
          amount: number
          days: number
          ended_on: string
          fee_id: string
          in_fees: boolean
          owed: number
          standing: string
          title: string
          waived_reason: string | null
        }[]
      }
      library_child_readable: { Args: { s: string; stu: string }; Returns: boolean }
      library_class_on: { Args: { p_day: string; p_student: string; s: string }; Returns: string }
      library_fee_head: { Args: { p_session: string; s: string }; Returns: undefined }
      library_fee_in_fees: { Args: { p_session: string; s: string }; Returns: boolean }
      library_give_by_title: {
        Args: {
          p_accession_no: string | null
          p_allow?: boolean
          p_author: string | null
          p_due?: string
          p_on?: string
          p_school: string
          p_staff: string | null
          p_student: string | null
          p_title: string
        }
        Returns: {
          due_on: string
          loan_id: string
        }[]
      }
      library_give_new_copy: {
        Args: {
          p_allow?: boolean
          p_author: string | null
          p_due?: string
          p_on?: string
          p_school: string
          p_staff: string | null
          p_student: string | null
          p_title: string
        }
        Returns: {
          due_on: string
          loan_id: string
        }[]
      }
      library_issue: {
        Args: {
          p_allow?: boolean
          p_copy: string
          p_due?: string
          p_on?: string
          p_staff: string | null
          p_student: string | null
        }
        Returns: {
          due_on: string
          loan_id: string
        }[]
      }
      library_late_fee_for: {
        Args: { p_amount: number; p_charged: string; p_days: number; p_most: number }
        Returns: number
      }
      library_late_fee_paid: { Args: { p_fee: string }; Returns: undefined }
      library_late_fee_unpaid: { Args: { s: string; stu: string }; Returns: boolean }
      library_late_fees_of: {
        Args: { s: string; stu: string }
        Returns: {
          amount: number
          days: number
          fee_id: string
          in_fees: boolean
          loan_id: string
          month: string
          owed: number
          session_id: string
          standing: string
          waived_reason: string
        }[]
      }
      library_leaving_books: {
        Args: {
          p_day?: string
          p_school: string
          p_staff: string | null
          p_student: string | null
        }
        Returns: {
          accession_no: string | null
          due_on: string
          loan_id: string
          title: string
        }[]
      }
      library_loans_out: {
        Args: { p_loan?: string; p_staff?: string; p_student?: string; s: string }
        Returns: {
          accession_no: string | null
          author: string | null
          book_id: string
          copy_id: string
          days_late: number
          due_on: string
          issued_on: string
          left_on: string | null
          loan_id: string
          renewals: number
          staff_id: string | null
          student_id: string | null
          title: string
        }[]
      }
      library_mark_copy: { Args: { p_copy: string; p_standing: string }; Returns: undefined }
      library_on: { Args: { s: string }; Returns: boolean }
      library_open_days: {
        Args: { p_days: string[]; p_students: string[]; s: string }
        Returns: {
          open_on: string
          ord: number
        }[]
      }
      library_out: {
        Args: { p_school: string }
        Returns: {
          accession_no: string | null
          author: string | null
          book_id: string
          borrower: string
          copy_id: string
          days_late: number
          due_on: string
          issued_on: string
          left_on: string | null
          loan_id: string
          renewals: number
          section_id: string | null
          staff_id: string | null
          student_id: string | null
          title: string
        }[]
      }
      library_renew: { Args: { p_due?: string; p_loan: string }; Returns: string }
      library_return: { Args: { p_loan: string; p_on?: string }; Returns: undefined }
      library_rule_for: {
        Args: { p_day: string; p_staff: string; p_student: string; s: string }
        Returns: {
          books_at_once: number
          borrower: string
          class_level_id: string | null
          created_at: string
          id: string
          loan_days: number
          renewals: number
          school_id: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "library_rules"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      library_sheet_rows: {
        Args: { p_rows: Json }
        Returns: {
          accession_no: string
          author: string
          isbn: string
          ord: number
          publisher: string
          reference: boolean
          shelf: string
          subject: string
          title: string
        }[]
      }
      library_waive_late_fee: { Args: { p_fee: string; p_reason: string }; Returns: undefined }
      library_words: { Args: { raw: string }; Returns: string }
      linked_to_child: { Args: { p_school: string; p_student: string }; Returns: boolean }
      lock_document: { Args: { p_document: string; p_take_over?: boolean }; Returns: string }
      long_leave_i_plan_from: { Args: { p_staff: string; p_starts_on: string }; Returns: string }
      long_leave_last_day: {
        Args: { p_back_on: string; p_ends_on: string; p_school: string; p_starts_on: string }
        Returns: string
      }
      long_leave_plan_begin: {
        Args: { p_from: string; p_school: string; p_staff: string; p_starts_on: string }
        Returns: string
      }
      long_leave_plan_days: { Args: { p_school: string }; Returns: number }
      // Kept by hand: p_layout is empty for a page the office writes itself, and
      // p_instead_of when the maker's screen showed none started.
      make_requested_certificate: {
        Args: {
          p_body: Json
          p_instead_of?: string | null
          p_layout: string | null
          p_request: string
          p_title: string
        }
        Returns: string
      }
      mark_homework_not_done: { Args: { p_homework: string; p_not_done: boolean; p_student: string }; Returns: boolean }
      long_leave_plan_save: { Args: { p_model: string; p_plan: Json; p_writing: string }; Returns: boolean }
      long_leave_tests: {
        Args: { p_staff: string; p_starts_on: string }
        Returns: { held_on: string; marks_due_on: string; name: string; teaching_group_id: string }[]
      }
      long_leaves_i_plan: { Args: Record<PropertyKey, never>; Returns: string[] }
      mark_consent_paper_mistake: { Args: { p_paper: string }; Returns: undefined }
      mark_notice_done: { Args: { p_notice_id: string; p_student_id?: string }; Returns: number }
      mark_paper_form_mistake: { Args: { p_paper: string }; Returns: undefined }
      mark_pay: {
        Args: { p_items: Json; p_key: string; p_month: string; p_school: string }
        Returns: { batch_id: string; saved: number; unchanged: number }[]
      }
      mark_request_done: { Args: { p_request_id: string }; Returns: undefined }
      mark_udise_released: { Args: { p_school: string; p_student: string }; Returns: string }
      may_mark_telling_wrong: {
        Args: { p_school: string; p_student: string }
        Returns: boolean
      }
      may_take_register: {
        Args: { p_day: string; p_section: string }
        Returns: boolean
      }
      // Kept by hand as nullable: "All staff" has no target.
      medical_visit_in_error: { Args: { p_visit: string }; Returns: undefined }
      medical_visit_may_be_private: {
        Args: { p_student: string }
        Returns: boolean
      }
      medical_visits_to_tell_me: {
        Args: { p_since: string }
        Returns: {
          came_at: string
          changed_at: string
          id: string
          in_error_at: string | null
          left_at: string | null
          outcome: string | null
          reason: string | null
          school_id: string
          student_id: string
          student_name: string
          told_family: boolean
        }[]
      }
      meeting_audiences: {
        Args: { s: string }
        Returns: {
          audience: string
          label: string
          sort_order: number
          target_id: string | null
        }[]
      }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_falls_on: {
        Args: { p_on: string; p_starts_on: string; p_until_on: string; p_weekdays: number[] }
        Returns: boolean
      }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_fields_checked: {
        Args: {
          p_link: string
          p_minutes: number
          p_note: string
          p_place: string
          p_starts_at: string
          p_starts_on: string
          p_title: string
          p_until_on: string
          p_weekdays: number[]
        }
        Returns: {
          card_id: string | null
          cancelled_at: string | null
          changed_at: string
          created_at: string
          id: string
          link: string | null
          minutes: number
          note: string
          organiser_staff_id: string
          place: string | null
          request_key: string
          school_id: string
          starts_at: string
          starts_on: string
          title: string
          until_on: string | null
          weekdays: number[]
        }
        SetofOptions: {
          from: "*"
          to: "meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_invite_label: {
        Args: { p_audience: string; p_me: string; p_targets: string[]; s: string }
        Returns: string
      }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_invites_checked: {
        Args: { p_invites: Json; p_me: string; s: string }
        Returns: {
          audience: string
          label: string
          targets: string[]
        }[]
      }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_of_mine: {
        Args: { p_meeting_id: string }
        Returns: {
          card_id: string | null
          cancelled_at: string | null
          changed_at: string
          created_at: string
          id: string
          link: string | null
          minutes: number
          note: string
          organiser_staff_id: string
          place: string | null
          request_key: string
          school_id: string
          starts_at: string
          starts_on: string
          title: string
          until_on: string | null
          weekdays: number[]
        }
        SetofOptions: {
          from: "*"
          to: "meetings"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      meeting_reach: {
        Args: { p_invites: Json; p_school_id: string }
        Returns: {
          family_count: number
          no_sign_in_count: number
          staff_count: number
        }[]
      }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_reaches_child: { Args: { p_child: string; p_meeting: string; s: string }; Returns: string }
      // Called only inside the meetings' functions (no grant to anyone).
      meeting_reaches_staff: { Args: { p_meeting: string; p_staff: string; s: string }; Returns: string }
      memory_about: {
        Args: { p_student: string; s: string }
        Returns: {
          about_on: string
          body: string
          chain_id: string
          corrected: boolean
          done_at: string | null
          due_on: string | null
          entry_id: string
          kind: string
          mine: boolean
          noted_at: string
          on_record: boolean
          until_on: string | null
          writer_name: string | null
        }[]
      }
      memory_about_checks: {
        Args: {
          p_application: string
          p_section: string
          p_side: string
          p_staff: string
          p_student: string
          s: string
        }
        Returns: undefined
      }
      memory_copy_made: {
        Args: { p_document_id?: string; p_entry: string; p_memory_ids?: string[]; p_state: string }
        Returns: undefined
      }
      memory_copy_recorded: {
        Args: { p_document_id?: string; p_entry: string; p_state: string; p_table: string }
        Returns: boolean
      }
      memory_current_for_owner: {
        Args: { p_entry: string }
        Returns: {
          about_on: string
          application_id: string | null
          body: string
          chain_id: string
          copy_at: string | null
          copy_document_id: string | null
          copy_memory_ids: string[]
          copy_state: string
          done_at: string | null
          due_on: string | null
          id: string
          kind: string
          noted_at: string
          owner_user_id: string
          replaced_at: string | null
          replaces_id: string | null
          request_key: string
          school_id: string
          section_id: string | null
          side: string
          source: string
          source_place: string | null
          staff_id: string | null
          student_id: string | null
          until_on: string | null
        }
        SetofOptions: {
          from: "*"
          to: "personal_memory"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      memory_done: { Args: { p_done: boolean; p_entry: string }; Returns: undefined }
      memory_family_leavers_due: {
        Args: Record<PropertyKey, never>
        Returns: { entries: number; owner_user_id: string; school_id: string }[]
      }
      // Called only inside memory_leavers_due and memory_remove_leaver (no grant to anyone).
      memory_leaver_due: { Args: { p_user: string; s: string }; Returns: boolean }
      memory_leavers_due: {
        Args: Record<PropertyKey, never>
        Returns: { entries: number; owner_user_id: string; school_id: string }[]
      }
      memory_remove_family_leaver: { Args: { p_user: string; s: string }; Returns: number }
      memory_remove_leaver: { Args: { p_user: string; s: string }; Returns: number }
      memory_side_open: { Args: { p_side: string; s: string }; Returns: boolean }
      memory_text_checks: { Args: { p_about_on: string; p_body: string }; Returns: undefined }
      memory_unsent_copies: {
        Args: { p_limit?: number }
        Returns: { entry: Json; rahat_table: string }[]
      }
      move_club_round: { Args: { p_last_day: string; p_round: string }; Returns: undefined }
      move_preview: {
        Args: { p_enrollment_id: string; p_on: string; p_to_section_id: string }
        Returns: Json
      }
      move_student: {
        Args: {
          p_enrollment_id: string
          p_on: string
          p_roll_no?: string
          p_to_section_id: string
        }
        Returns: string
      }
      // Kept by hand: an ability for the whole school has no Classes and no
      // Section; Postgres records no nullability for a RETURNS TABLE column.
      // Called only inside the access rule's functions (no grant to anyone).
      my_abilities: {
        Args: { p_code: string }
        Returns: {
          class_level_ids: string[] | null
          given: boolean
          school_id: string
          scope: string
          section_id: string | null
        }[]
      }
      // section is null while a child has no Section.
      my_bus_children: {
        Args: { p_school: string }
        Returns: {
          bus_id: string
          child: string
          section: string | null
          stop_id: string
          student_id: string
          trip: string
        }[]
      }
      // stop_id is null for a child who is not on the list, student_id until whoever keeps transport says who that is; state and what follows are null before the first tap.
      my_bus_day: {
        Args: { p_school: string }
        Returns: {
          bus_id: string
          child: string
          is_new: boolean
          mark_id: string | null
          needs_person: boolean
          not_listed: boolean
          note: string | null
          passenger_id: string
          route_id: string
          section: string | null
          state: string | null
          state_at: string | null
          state_stop: string | null
          stop_id: string | null
          student_id: string | null
          to_name: string | null
          trip: string
          why_not: string | null
        }[]
      }
      // stop and at are null for a child who leaves, was_stop for one who joins, until when
      // nothing ends it, section while the child has none.
      my_bus_joining_leaving: {
        Args: { p_school: string }
        Returns: {
          at: string | null
          bus_id: string
          child: string
          on_day: string
          section: string | null
          stop: string | null
          student_id: string
          trip: string
          until: string | null
          was_stop: string | null
          what: string
        }[]
      }
      // left_at is null until the bus home leaves the school, finished_at until "Bus empty".
      my_bus_journeys: {
        Args: { p_school: string }
        Returns: {
          bus_id: string
          finished_at: string | null
          left_at: string | null
          route_id: string
          started_at: string
          trip: string
        }[]
      }
      // answers is a list of {answer, by, at}.
      my_bus_messages: {
        Args: { p_school: string }
        Returns: {
          answers: Json
          at: string
          by_job: string
          by_name: string
          child: string | null
          children: number
          finished_at: string | null
          message_id: string
          minutes: number | null
          note: string | null
          route_id: string
          trip: string
          what: string
        }[]
      }
      // Called only inside the transport functions (no grant to anyone).
      my_bus_routes_today: {
        Args: Record<PropertyKey, never>
        Returns: {
          bus_id: string
          job: string
          route_id: string
          school_id: string
          staff_id: string
          trip: string
        }[]
      }
      // left_on is null while no last day is recorded.
      my_bus_schools: {
        Args: Record<PropertyKey, never>
        Returns: {
          full_name: string
          has_left: boolean
          kind: string
          left_on: string | null
          name: string
          school_id: string
          slug: string
          staff_id: string
        }[]
      }
      // A time is null where the bus does not stop on that journey.
      my_bus_stops: {
        Args: { p_school: string }
        Returns: {
          bus_id: string
          route: string
          route_id: string
          stop: string
          stop_id: string
          to_home: string | null
          to_school: string | null
        }[]
      }
      // number_plate is null while the school has not typed it, valid_to while a turn has no last
      // day, with_name on a turn that is not today's or when nobody else is on the bus.
      my_bus_turns: {
        Args: { p_school: string }
        Returns: {
          bus: string
          bus_id: string
          is_today: boolean
          job: string
          number_plate: string | null
          valid_from: string
          valid_to: string | null
          with_name: string | null
        }[]
      }
      my_buses_today: {
        Args: Record<PropertyKey, never>
        Returns: {
          bus_id: string
          job: string
          school_id: string
          staff_id: string
        }[]
      }
      my_codes: { Args: { s: string }; Returns: string[] }
      my_departments_today: {
        Args: Record<PropertyKey, never>
        Returns: {
          department_id: string
          school_id: string
        }[]
      }
      my_handovers: {
        Args: { p_school: string }
        Returns: { leaver_id: string; leaver_name: string | null; left_on: string; opens_on: string; parts: number }[]
      }
      // Called only inside my_handovers() (no grant to anyone).
      my_handovers_on: {
        Args: { p_school: string; p_today: string; p_user: string }
        Returns: { leaver_id: string; leaver_name: string | null; left_on: string; opens_on: string; parts: number }[]
      }
      // Kept by hand, for the same reason as my_abilities: a responsibility
      // names a Section, Classes or a subject only when it applies to one.
      my_leaving_days: {
        Args: Record<PropertyKey, never>
        Returns: {
          last_day: string
          school_id: string
          staff_id: string
          until_on: string
        }[]
      }
      my_memory_list: {
        Args: { p_all?: boolean; p_side: string; s: string }
        Returns: {
          about_on: string
          application_id: string | null
          body: string
          chain_id: string
          child_masked: boolean
          child_name: string | null
          colleague: string | null
          copy_state: string
          corrected: boolean
          done_at: string | null
          due_on: string | null
          entry_id: string
          kind: string
          noted_at: string
          replaced_at: string | null
          section: string | null
          section_id: string | null
          staff_id: string | null
          student_id: string | null
          until_on: string | null
        }[]
      }
      my_own_codes: { Args: { s: string }; Returns: string[] }
      my_own_pay_from: { Args: { s: string }; Returns: string | null }
      my_rahat_update_thanks: {
        Args: { p_school: string; p_side: string }
        Returns: { id: string }[]
      }
      my_rahat_updates: {
        Args: { p_school: string; p_side: string }
        Returns: {
          id: string
          release: string
          released_at: string
          title: string
          words: string
        }[]
      }
      my_responsibilities: {
        Args: Record<PropertyKey, never>
        Returns: {
          class_level_ids: string[] | null
          code: string
          school_id: string
          section_id: string | null
          subject_id: string | null
        }[]
      }
      // Kept by hand: left_on is empty while no last day is set; Postgres
      // records no nullability for a RETURNS TABLE column.
      my_schools: {
        Args: Record<PropertyKey, never>
        Returns: {
          has_left: boolean
          left_on: string | null
          name: string
          role: string
          school_id: string
          slug: string
        }[]
      }
      my_signature_image: {
        Args: { p_school_id: string }
        Returns: {
          file_id: string
          saved_at: string
          storage_path: string
        }[]
      }
      // Kept by hand as nullable: no staff row in the school, or the person
      // has left it, gives no id (migration 20261003120000).
      my_staff_id: { Args: { s: string }; Returns: string | null }
      my_staff_ids: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Kept by hand as nullable: a leave told on its day may have no reason
      // or words yet.
      my_tests_children_on_leave: {
        Args: { p_from: string }
        Returns: {
          assessment_id: string
          conducted_on: string
          ends_on: string
          leave_id: string
          note: string | null
          reason: string | null
          reason_given_at: string | null
          reason_given_by_name: string | null
          reason_note: string | null
          source: string
          starts_on: string
          student_id: string
          teaching_group_id: string
          test_name: string
          told_at: string
          told_by_name: string
        }[]
      }
      my_own_children: {
        Args: Record<PropertyKey, never>
        Returns: {
          on_parent_side: boolean
          school_id: string
          student_id: string
        }[]
      }
      // Called only inside the access rule's functions (no grant to anyone).
      my_staffing: {
        Args: Record<PropertyKey, never>
        Returns: {
          codes: string[]
          is_admin: boolean
          reach: string
          school_id: string
          staff_id: string
        }[]
      }
      // Kept by hand as nullable: a null p_staff takes the name away.
      name_register_teacher: {
        Args: { p_day: string; p_section: string; p_staff: string | null }
        Returns: undefined
      }
      // Called only by the next-year list functions (no grant to anyone).
      next_year_children_here: {
        Args: { p_session: string }
        Returns: {
          admission_id: string
          class_level_id: string
          place_id: string
          section_id: string
          student_id: string
        }[]
      }
      // Called only by incoming_children_i_see_published() (no grant to anyone).
      next_year_incoming_children: {
        Args: Record<PropertyKey, never>
        Returns: {
          class_level_id: string
          school_id: string
          section_id: string
          student_id: string
        }[]
      }
      // Called only by the next-year list functions (no grant to anyone).
      // Kept by hand: a child waiting has no Class to start on, and a child
      // with no line that counts has no line.
      next_year_children_lines: {
        Args: { p_session: string }
        Returns: {
          admission_id: string
          class_level_id: string
          line_id: string | null
          line_list_id: string | null
          place_id: string
          section_id: string
          starts_on_class_level_id: string | null
          student_id: string
          waits_for_class_level_id: string | null
        }[]
      }
      // For the admin and the principal: children waiting on no list because
      // the Class they go into has no Section next year yet.
      next_year_children_waiting: {
        Args: { p_session: string }
        Returns: {
          student_id: string
          this_year_class_level_id: string
          this_year_section_id: string
          waits_for_class_level_id: string
        }[]
      }
      // Called only by the next-year list functions (no grant to anyone).
      next_year_list_arranger: {
        Args: { p_class_level: string; p_school: string; p_session: string }
        Returns: boolean
      }
      // Kept by hand: a child with no line yet (not yet placed) has every line
      // field empty, and a placed child's line can name nobody who set it.
      next_year_list_lines: {
        Args: { p_list: string }
        Returns: {
          filled_by: string | null
          line_id: string | null
          outcome: string | null
          set_at: string | null
          set_by: string | null
          student_id: string
          this_year_class_level_id: string
          this_year_section_id: string
          to_section_id: string | null
        }[]
      }
      // Called only by the next-year list functions (no grant to anyone).
      next_year_list_members: {
        Args: { p_list: string }
        Returns: {
          admission_id: string
          line_id: string
          place_id: string
          student_id: string
          this_year_class_level_id: string
          this_year_section_id: string
        }[]
      }
      next_year_list_visible: {
        Args: { p_class_level: string; p_school: string; p_session: string }
        Returns: boolean
      }
      next_year_seats: {
        Args: { p_session: string }
        Returns: {
          already_placed: number
          capacity: number
          class_level_id: string
          on_lists: number
          section_id: string
        }[]
      }
      // Called only inside open_next_year_list() (no grant to anyone).
      next_year_sections_way: { Args: { p_school: string }; Returns: string }
      // Called only by the next-year list functions (no grant to anyone); empty
      // when the children wait.
      next_year_start_class: {
        Args: { p_class_level: string; p_session: string }
        Returns: string | null
      }
      // Called only by the next-year list functions (no grant to anyone).
      next_year_year_before: { Args: { p_session: string }; Returns: string }
      normalize_admission_no: { Args: { raw: string }; Returns: string }
      not_a_promise: { Args: { p_entry: string }; Returns: string[] }
      // Kept by hand: section, grade and subject can be empty (an unnamed
      // Section, a Class with no level, and attendance carries no subject
      // since step 5a), but Postgres records no nullability for a RETURNS
      // TABLE column, so a regeneration types them non-null.
      note_admission_answer_email: {
        Args: { p_emailed: boolean; p_question_id: string }
        Returns: undefined
      }
      note_entry_draw_notice: {
        Args: { p_draw_id: string; p_failed: number; p_sent: number }
        Returns: undefined
      }
      note_entry_list_notice: {
        Args: { p_failed: number; p_list_id: string; p_sent: number }
        Returns: undefined
      }
      // Kept by hand as nullable: before a person's first visit has ended
      // there is no start for the "New" tags (migration 20261027120000).
      note_for_record: {
        Args: {
          p_about_on?: string
          p_application?: string
          p_body: string
          p_key: string
          p_source_place?: string
          p_student?: string
          s: string
        }
        Returns: string
      }
      note_visit: { Args: { p_school_id: string }; Returns: string | null }
      // Called only inside the tellings' functions (no grant to anyone).
      note_telling_section: {
        Args: { p_student: string; s: string }
        Returns: string
      }
      notice_added_file: {
        Args: { p_file: string; p_notice: string }
        Returns: {
          content_type: string
          original_name: string
          storage_path: string
        }[]
      }
      // Called only inside the notices' functions (no grant to anyone).
      notice_audience_label: {
        Args: { p_audience: string; p_targets: string[]; s: string }
        Returns: string
      }
      // Kept by hand: target_id is empty for the whole school and all staff;
      // Postgres records no nullability for a RETURNS TABLE column.
      notice_audiences: {
        Args: { s: string }
        Returns: {
          audience: string
          label: string
          sort_order: number
          target_id: string | null
        }[]
      }
      // Kept by hand as nullable: a child not placed in a Section today has
      // no place, and admission numbers are optional.
      notice_children: {
        Args: { p_school_id: string; p_search: string }
        Returns: {
          admission_no: string | null
          full_name: string
          place: string | null
          student_id: string
        }[]
      }
      // Kept by hand as nullable: null for anyone but the notice's sender,
      // the principal and the admin (migration 20261111210000).
      notice_done_count: { Args: { p_notice_id: string }; Returns: number | null }
      notice_held_by_me: { Args: { p_notice: string }; Returns: boolean }
      notice_may_close: { Args: { p_notice: string }; Returns: boolean }
      choose_files_receiver: { Args: { p_school: string; p_staff: string; p_receiver: string | null }; Returns: undefined }
      // Rahat's server only (the service role).
      documents_pass_on_leavers: { Args: { p_limit: number }; Returns: number }
      notice_files_open_to_me: { Args: { p_notice: string }; Returns: boolean }
      notice_files_given: {
        Args: { p_notice: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          file_id: string
          file_row_id: string
          given_at: string
          name: string | null
          original_name: string
          staff_id: string | null
          storage_path: string
          student_id: string | null
        }[]
      }
      // Called only inside the notices' functions (no grant to anyone).
      notice_leads_all_staff: { Args: { s: string }; Returns: boolean }
      notice_next_holders: { Args: { p_notice: string; p_on: string }; Returns: string[] }
      // Called only inside the notices' functions (no grant to anyone). Kept
      // by hand: a row is a child's or a member of staff's, never both.
      notice_people: {
        Args: { p_audience: string; p_sender: string; p_targets: string[]; s: string }
        Returns: {
          on_rahat: boolean
          staff_id: string | null
          student_id: string | null
        }[]
      }
      notice_plan_change_moves: {
        Args: { p_change: string; p_from: string; p_me: string }
        Returns: boolean
      }
      notice_reach: {
        Args: { p_audience: string; p_school_id: string; p_targets: string[] }
        Returns: {
          no_sign_in_count: number
          recipient_count: number
        }[]
      }
      notice_reaches_me: {
        Args: { p_notice: string }
        Returns: boolean
      }
      // Called only inside the notices' functions (no grant to anyone).
      notice_sections: { Args: { s: string }; Returns: string[] }
      // Kept by hand: a child not placed today has no Section; Postgres
      // records no nullability for a RETURNS TABLE column.
      notice_waiting_families: {
        Args: { p_notice_id: string }
        Returns: {
          full_name: string
          on_rahat: boolean
          section_id: string | null
          section_label: string | null
          student_id: string
        }[]
      }
      // Called only inside the notices' functions (no grant to anyone).
      notice_whole_school: { Args: { s: string }; Returns: boolean }
      notices_held_for_me: {
        Args: { s: string }
        Returns: {
          asks_reply: boolean
          audience: string
          audience_label: string
          done_count: number
          due_on: string | null
          level: string
          no_sign_in_count: number
          notice_id: string
          recipient_count: number
          reply_count: number
          sender_name: string
          sent_at: string
          title: string
          withdrawn_at: string | null
        }[]
      }
      notices_i_hold: { Args: Record<PropertyKey, never>; Returns: string[] }
      notices_i_sent: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Kept by hand as nullable: a teacher's send carries their name and
      // Rahat's carries none, and a child not placed has no Section
      // (migration 20261111040000).
      notes_told_to_my_family: {
        Args: { s: string }
        Returns: {
          from_rahat: boolean
          section_label: string | null
          sent_at: string
          sent_by_name: string | null
          student_id: string
          telling_id: string
          words: string
        }[]
      }
      // Kept by hand as nullable: a mark the Rahat team or the sample data
      // wrote has no marked_at (migration 20261029120000).
      office_takes_its_people: { Args: { p_staff: string; s: string }; Returns: undefined }
      open_next_year_list: { Args: { p_class_level: string; p_session: string }; Returns: string }
      paper_form_families: {
        Args: { p_notices: string[] }
        Returns: {
          notice_id: string
          record_again: boolean
          signed_on: string | null
          student_id: string
        }[]
      }
      // Called only inside record_signed_on_paper() (no grant to anyone).
      paper_form_follower: { Args: { p_notice: string; p_student: string }; Returns: boolean }
      paper_form_readable: { Args: { p_paper: string }; Returns: boolean }
      // Called only by the functions of 20261223060000 (no grant to anyone).
      paper_form_standing: { Args: { p_notice: string; p_student: string }; Returns: string }
      // Called only inside notice_recipients_guard() (no grant to anyone).
      paper_form_undone: { Args: { p_notice: string; p_student: string }; Returns: boolean }
      parent_child_attendance: {
        Args: { stu: string }
        Returns: {
          academic_year: string
          class_label: string
          day: string
          grade: number | null
          marked_at: string | null
          section: string | null
          status: string
          subject: string | null
        }[]
      }
      // Kept by hand: a rule may name no source; Postgres records no
      // nullability for a RETURNS TABLE column.
      parent_child_attendance_rules: {
        Args: { stu: string }
        Returns: {
          class_name: string
          close_days: number
          counted_until: string
          min_percent: number
          rule_id: string
          session_ends: string
          session_id: string
          session_starts: string
          set_by: string
          source: string | null
        }[]
      }
      // Kept by hand: a 'place' row has no name, dates or Saturdays, a 'week'
      // row no name or dates, and a day no Saturdays; only a day has an id,
      // whole_school and created_at; place_to is empty for an open place.
      parent_child_calendar: {
        Args: { stu: string }
        Returns: {
          created_at: string | null
          day_id: string | null
          ends_on: string | null
          kind: string
          name: string | null
          place_from: string
          place_to: string | null
          saturdays: string | null
          session_ends: string
          session_starts: string
          starts_on: string | null
          whole_school: boolean | null
        }[]
      }
      parent_child_calendar_news: {
        Args: { stu: string }
        Returns: { announcement_id: string; created_at: string; what: string }[]
      }
      // Kept by hand: an open request has not been answered or taken back;
      // Postgres records no nullability for a RETURNS TABLE column.
      parent_child_certificate_requests: {
        Args: { stu: string }
        Returns: {
          asked_at: string
          asked_by_name: string
          being_made: boolean
          certificate: string
          closed_at: string | null
          id: string
          issued_number: string | null
          outcome: string | null
          purpose: string
          reply: string | null
          taken_back_at: string | null
        }[]
      }
      // Kept by hand: a move has no Class teacher when its Section has none
      // today, and a new Class teacher no Section before; Postgres records no
      // nullability for a RETURNS TABLE column.
      parent_child_changes: {
        Args: { stu: string }
        Returns: {
          arrived_at: string
          class_teacher: string | null
          from_label: string | null
          kind: string
          on_day: string
          ref_id: string
          section_label: string | null
        }[]
      }
      parent_child_substitutions: {
        Args: { stu: string }
        Returns: {
          arrived_at: string
          kind: string
          on_day: string
          period: string
          ref_id: string
          section_label: string
          starts_at: string
          subject: string
          substitute: string
        }[]
      }
      // Kept by hand: replaces and replaced_by are empty for a document that
      // corrects nothing the family saw, or that nothing has replaced, and
      // term for anything but a report card; Postgres records no nullability
      // for a RETURNS TABLE column.
      parent_child_documents: {
        Args: { p_student: string }
        Returns: {
          id: string
          issued_on: string
          kind: string
          number: string
          replaced_by: string | null
          replaces: string | null
          shown_at: string
          stands: boolean
          storage_path: string
          term: string | null
          title: string
        }[]
      }
      // Kept by hand: only a house has a colour, and a note and a post are
      // optional; Postgres records no nullability for a RETURNS TABLE column.
      parent_child_groups: {
        Args: { stu: string }
        Returns: {
          colour: string | null
          group_id: string
          in_charge: string[]
          kind: string
          name: string
          note: string | null
          post: string | null
        }[]
      }
      parent_child_handed_in: {
        Args: { stu: string }
        Returns: {
          can_hand_in: boolean
          // Kept by hand as nullable, as is handed_in_at: most pieces were not handed in through Rahat.
          changed_at: string | null
          files: Json
          handed_in_at: string | null
          homework_id: string
        }[]
      }
      parent_child_homework: {
        Args: { stu: string }
        Returns: {
          body: string
          // Kept by hand as nullable: a piece never changed carries none.
          changed_at: string | null
          due_on: string
          files: Json
          homework_id: string
          // Kept by hand as nullable: a child who did it carries none.
          not_done_at: string | null
          set_at: string
          set_by_name: string
          subject: string
        }[]
      }
      // Kept by hand as nullable: a child may be in no house.
      parent_child_house_points: { Args: { stu: string }; Returns: number | null }
      // Kept by hand: the family's words are empty when none were written or the
      // school recorded the leave, and the taking back is empty until someone
      // takes it back; Postgres records no nullability for a RETURNS TABLE column.
      // Kept by hand as nullable: a leave told on its day may have no reason yet.
      parent_child_leaves: {
        Args: { stu: string }
        Returns: {
          ends_on: string
          ends_on_was: string | null
          id: string
          note: string | null
          reason: string | null
          reason_given_at: string | null
          reason_given_by_name: string | null
          reason_given_source: string | null
          reason_note: string | null
          shortened_at: string | null
          source: string
          starts_on: string
          taken_back_by_name: string | null
          taken_back_source: string | null
          told_at: string
          told_by_me: boolean
          told_by_name: string
          withdrawn_at: string | null
        }[]
      }
      // Kept by hand: the new school is optional, and an open notice has not
      // been settled or taken back; Postgres records no nullability for a
      // RETURNS TABLE column.
      parent_child_leaving_notices: {
        Args: { stu: string }
        Returns: {
          id: string
          last_day: string
          new_school: string | null
          reason: string
          settled_at: string | null
          settled_last_day: string | null
          taken_back_at: string | null
          told_at: string
          told_by_name: string
        }[]
      }
      // Kept by hand: a test can have no part of assessment and no date, and
      // an absent child has no mark; Postgres records no nullability for a
      // RETURNS TABLE column.
      parent_child_marks: {
        Args: { stu: string }
        Returns: {
          component: string | null
          conducted_on: string | null
          max_marks: number
          obtained_marks: number | null
          shared_on: string
          status: string
          subject: string
          test_id: string
          test_name: string
        }[]
      }
      // Kept by hand: as parent_child_marks, and the class average is empty
      // below five marks, corrected_at empty unless this child's mark was
      // corrected after parents first saw the test, term_name empty for a
      // test in no term (a LEFT join).
      parent_child_progress_cards: {
        Args: { stu: string }
        Returns: {
          areas: Json
          card_id: string
          shared_at: string
          term: string
          term_starts_on: string
          written_by: string
        }[]
      }
      // Kept by hand: a place still running has no end, and a child may have no
      // roll number; Postgres records no nullability for a RETURNS TABLE column.
      parent_child_ptm_times: {
        Args: { stu: string }
        Returns: {
          place_from: string
          place_to: string | null
          ptm_times: Json
          roll_no: string | null
          session_starts: string
        }[]
      }
      // Kept by hand: a remark about the child as a whole names no subject
      // (a LEFT join); Postgres records no nullability for a RETURNS TABLE
      // column.
      parent_child_remarks: {
        Args: { stu: string }
        Returns: {
          body: string
          remark_id: string
          shared_at: string
          subject: string | null
          written_at: string
          written_by: string
        }[]
      }
      parent_child_results: {
        Args: { stu: string }
        Returns: {
          class_average: number | null
          component: string | null
          conducted_on: string | null
          corrected_at: string | null
          first_shared_at: string
          max_marks: number
          obtained_marks: number | null
          session_name: string
          status: string
          subject: string
          term_name: string | null
          test_id: string
          test_name: string
        }[]
      }
      parent_child_tests: {
        Args: { p_from: string; stu: string }
        Returns: {
          conducted_on: string
          subject_name: string
          test_name: string
        }[]
      }
      // Kept by hand: class_label is empty for a child with no open place in
      // the school's current session (a LEFT join), and last_day and
      // reads_until for a child who has not left; Postgres records no
      // nullability for a RETURNS TABLE column.
      parent_children_display: {
        Args: Record<PropertyKey, never>
        Returns: {
          at_school: boolean
          class_label: string | null
          last_day: string | null
          reads_until: string | null
          school_id: string
          school_name: string
          student_id: string
        }[]
      }
      // Kept by hand: a club's lines may be empty, and the family may not have
      // chosen yet; Postgres records no nullability for a RETURNS TABLE column.
      parent_club_choices: {
        Args: { stu: string }
        Returns: {
          about: string | null
          answered: boolean
          choice: number | null
          chosen_at: string | null
          chosen_by_name: string | null
          chosen_by_relation: string | null
          group_id: string
          in_charge: string[]
          is_new: boolean
          last_day: string
          learns: string | null
          name: string
          note: string | null
          places: number | null
          places_by: string
          round_id: string
          take_turns: boolean
        }[]
      }
      // Kept by hand: no club when there was no place in any the family chose.
      parent_club_places: {
        Args: { stu: string }
        Returns: {
          choice: number | null
          group_id: string | null
          name: string | null
          note: string | null
          placed_at: string
          round_id: string
        }[]
      }
      parent_confirm_child: { Args: { sch: string; stu: string }; Returns: boolean }
      parent_deny_links: { Args: { sch: string }; Returns: boolean }
      // Kept by hand as nullable: a meeting held in person has no link, one
      // online no place, one held once no last day; an organiser still at the
      // school has no last day, and a meeting not cancelled no time for it.
      parent_consents: {
        Args: Record<PropertyKey, never>
        Returns: {
          agreed: boolean | null
          answered_at: string | null
          answered_by_name: string | null
          answered_by_relation: string | null
          contact: Json
          needs_answer: boolean
          people: Json
          school_id: string
          school_name: string
          signed_on: string | null
          student_id: string
          student_name: string
        }[]
      }
      parent_meetings: {
        Args: Record<PropertyKey, never>
        Returns: {
          cancelled_at: string | null
          changed_at: string
          days_off: Json
          family_cant_come: string[]
          invited_at: string
          link: string | null
          meeting_id: string
          minutes: number
          note: string
          organiser_left_on: string | null
          organiser_name: string
          place: string | null
          school_id: string
          starts_at: string
          starts_on: string
          student_id: string
          title: string
          until_on: string | null
          weekdays: number[]
        }[]
      }
      // Kept by hand: the text of a withdrawn notice, a deadline, the days it
      // takes, when replies close, Done, the reply, the reminder and the
      // closing can all be empty; Postgres records no nullability for a
      // RETURNS TABLE column.
      parent_notices: {
        Args: Record<PropertyKey, never>
        Returns: {
          asks_reply: boolean
          audience_label: string
          body: string | null
          done_at: string | null
          due_on: string | null
          lead_days: number | null
          level: string
          notice_id: string
          replied_at: string | null
          replies_close_on: string | null
          reminded_at: string | null
          reply_text: string | null
          school_id: string
          sender_name: string
          sent_at: string
          student_id: string
          title: string
          withdrawn_at: string | null
          withdrawn_by_name: string | null
          closed_at: string | null
          closed_by_name: string | null
        }[]
      }
      // Kept by hand, for the same reason as parent_children_display.
      parent_pending_confirmations: {
        Args: Record<PropertyKey, never>
        Returns: {
          class_label: string | null
          school_id: string
          school_name: string
          student_full_name: string
          student_id: string
        }[]
      }
      // Kept by hand: everything after the school's name can be empty (a child
      // not placed, no Class teacher, no guide written, no book list); Postgres
      // records no nullability for a RETURNS TABLE column.
      parent_welcome_guides: {
        Args: Record<PropertyKey, never>
        Returns: {
          book_list: Json | null
          book_list_uploaded_at: string | null
          class_label: string | null
          class_name: string | null
          class_teacher: string | null
          contacts: string | null
          first_day: string | null
          guide_updated_at: string | null
          school_id: string
          school_name: string
          student_id: string
          student_name: string
          timings: string | null
          uniform: string | null
        }[]
      }
      pattern_telling_class_teacher: { Args: { p_student: string; s: string }; Returns: string }
      pattern_telling_has_family: { Args: { p_student: string; s: string }; Returns: boolean }
      pattern_telling_marks_shared: { Args: { p_marks: string[] }; Returns: boolean }
      pattern_telling_record: {
        Args: { p_pattern: string; p_send: boolean; p_title: string; p_words: string }
        Returns: {
          telling_id: string
          telling_state: string
        }[]
      }
      pattern_telling_should_not_have_gone: { Args: { p_telling: string }; Returns: undefined }
      pattern_tellings_due: {
        Args: { p_limit: number; p_send: boolean }
        Returns: {
          facts: Json
          first_name: string
          full_name: string
          kind: string
          pattern_id: string
          school_id: string
          student_id: string
        }[]
      }
      pattern_tellings_tidy: { Args: Record<PropertyKey, never>; Returns: number }
      patterns_told_to_my_family: {
        Args: { s: string }
        Returns: {
          from_rahat: boolean
          section_label: string | null
          sent_at: string
          sent_by_name: string | null
          student_id: string
          telling_id: string
          words: string
        }[]
      }
      pay_adds_up: {
        Args: { p_deductions: number; p_gross: number; p_lines: Json; p_net: number }
        Returns: boolean
      }
      // Kept by hand: staff.full_name may be empty (a member of staff added by
      // email alone), which the generator cannot tell of a returned column.
      pay_contact: {
        Args: { p_month: string; p_school: string }
        Returns: { full_name: string | null; staff_id: string }[]
      }
      pay_finance_route: {
        Args: { p_school: string }
        Returns: { department_id: string; name: string; to_payslips: boolean }[]
      }
      pay_lines_are_valid: { Args: { p: Json }; Returns: boolean }
      pay_month_counts: {
        Args: { p_month: string; p_school: string }
        Returns: { on_staff: number; paid: number; recorded: number }[]
      }
      pay_names_in_month: {
        Args: { p_month: string; p_school: string }
        Returns: { email: string; name: string; staff_id: string }[]
      }
      pay_office_today: { Args: { s: string }; Returns: string[] }
      pay_on_staff: { Args: { p_month: string; p_school: string; p_staff: string }; Returns: boolean }
      pay_recorder: { Args: { p_key: string; p_month: string; p_school: string }; Returns: string }
      permission_code_is_known: { Args: { code: string }; Returns: boolean }
      pin_page: {
        Args: { p_school_id: string; p_screen: string; p_subject_id?: string; p_subject_kind?: string }
        Returns: string
      }
      place_as_of: {
        Args: { p_on: string; p_student: string; s: string }
        Returns: {
          class_name: string
          class_teacher: string | null
          section: string
          section_id: string
        }[]
      }
      place_child_on_bus: {
        Args: {
          p_from: string
          p_reason?: string
          p_stop: string
          p_student: string
          p_trips: string[]
          p_until?: string
        }
        Returns: undefined
      }
      place_children_on_buses: {
        Args: {
          p_from: string
          p_places: Json
          p_reason?: string
          p_school: string
          p_until?: string
        }
        Returns: undefined
      }
      place_club_children: { Args: { p_places: Json; p_round: string }; Returns: undefined }
      place_student: {
        Args: { p_from: string; p_roll_no?: string; p_section_id: string; p_student_id: string }
        Returns: string
      }
      plan_section_move: {
        Args: {
          p_enrollment_id: string
          p_on: string
          p_roll_no?: string
          p_to_section_id: string
        }
        Returns: string
      }
      // Kept by hand: a child may have no admission number, no place today and
      // no last day; Postgres records no nullability for a RETURNS TABLE column.
      possible_same_child: {
        Args: {
          p_admission_no: string
          p_date_of_birth: string
          p_full_name: string
          p_school_id: string
        }
        Returns: {
          admission_no: string | null
          full_name: string
          left_on: string | null
          place: string | null
          same_number: boolean
          student_id: string
        }[]
      }
      preview_last_day: {
        Args: { p_from: string; p_on: string; p_student: string }
        Returns: Json
      }
      progress_card_areas_ok: { Args: { a: Json }; Returns: boolean }
      progress_card_children: { Args: { p_section: string; p_term: string }; Returns: string[] }
      progress_card_classes: { Args: { s: string }; Returns: string[] }
      progress_card_finished: { Args: { a: Json }; Returns: boolean }
      progress_card_groups: { Args: { s: string }; Returns: string[] }
      // Called only inside progress_card_sections() (no grant to anyone).
      progress_card_last_year: { Args: { p_school: string }; Returns: string }
      progress_card_sections: { Args: Record<PropertyKey, never>; Returns: string[] }
      progress_cards_of_my_sections: { Args: Record<PropertyKey, never>; Returns: string[] }
      publish_entry_list: { Args: { p_list_id: string; p_seen: string }; Returns: undefined }
      published_tests_i_see_whole: { Args: Record<PropertyKey, never>; Returns: string[] }
      publish_entry_scheme: { Args: { p_scheme_id: string; p_seen: string }; Returns: undefined }
      put_it_back: { Args: { p_change: string }; Returns: undefined }
      rahat_away_call: { Args: Record<PropertyKey, never>; Returns: number | null }
      rahat_away_due: {
        Args: { p_limit: number; p_now: string }
        Returns: {
          at_time: string
          next_run_at: string
          on_date: string | null
          school_id: string
          task_id: string
          title: string
          user_id: string
          weekdays: number[]
          words: string
        }[]
      }
      rahat_away_prepare_due: {
        Args: { p_limit: number; p_now: string }
        Returns: { last_message_at: string; school_id: string; user_id: string }[]
      }
      rahat_away_state: {
        Args: { s: string }
        Returns: { on_since: string | null; this_device: boolean }[]
      }
      rahat_decide_card: { Args: { p_card: string; p_decision: string; p_final?: Json }; Returns: string }
      rahat_decide_school_skill: { Args: { p_approve: boolean; p_skill: string }; Returns: string }
      rahat_note_remembered_sign_in: { Args: Record<PropertyKey, never>; Returns: boolean }
      // Called only inside rahat_away_prepare_due (no grant to anyone).
      rahat_prepared_reply_key: {
        Args: { p_at: string; p_request: string; p_user: string }
        Returns: string
      }
      rahat_promise: {
        Args: {
          p_body: string
          p_due_on: string
          p_from_table: string
          p_from_version: string
          p_model: string
        }
        Returns: string
      }
      // Called only inside rahat_away_prepare_due (no grant to anyone).
      rahat_quiet_at: { Args: { p_now: string; s: string }; Returns: boolean }
      rahat_records_upkeep: { Args: Record<PropertyKey, never>; Returns: Json }
      // Called only inside the "while I'm gone" functions (no grant to anyone).
      rahat_remembered_live: {
        Args: { p_now: string; p_session: string; p_user: string }
        Returns: boolean
      }
      rahat_reminder_done: { Args: { p_id: string }; Returns: string | null }
      rahat_reminder_later: { Args: { p_id: string; p_until: string }; Returns: undefined }
      rahat_reminder_next: {
        Args: { p_after: string; p_first: string; p_repeats: string }
        Returns: string | null
      }
      rahat_reminders_upkeep: { Args: Record<PropertyKey, never>; Returns: Json }
      rahat_set_away: { Args: { p_on: boolean; s: string }; Returns: string | null }
      rahat_set_reminder: {
        Args: {
          p_card?: string | null
          p_first_at: string
          p_key: string
          p_repeats?: string | null
          p_student?: string | null
          p_words: string
          s: string
        }
        Returns: string
      }
      rahat_skill_new_version: { Args: { p_skill: string; p_steps: string }; Returns: number }
      // Called only inside the skill functions (no grant to anyone).
      rahat_skill_to_change: {
        Args: { p_skill: string }
        Returns: {
            created_at: string
            current_version: number
            decided_at: string | null
            decided_by: string | null
            id: string
            name: string
            origin: string
            owner_user_id: string | null
            proposed_by: string | null
            school_id: string
            scope: string
            side: string
            status: string
            stopped_at: string | null
        }
        SetofOptions: {
          from: "*"
          to: "rahat_skills"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      rahat_skill_use_version: { Args: { p_n: number; p_skill: string }; Returns: undefined }
      rahat_stop_reminder: { Args: { p_id: string }; Returns: undefined }
      rahat_stop_skill: { Args: { p_skill: string }; Returns: undefined }
      rahat_stop_task: { Args: { p_task: string }; Returns: undefined }
      rahat_take_back_reminder: { Args: { p_id: string }; Returns: boolean }
      rahat_update_thanks_whom: {
        Args: { p_group: string; p_update: string }
        Returns: { person: string; side: string }[]
      }
      reads_salary_questions_today: { Args: { p_staff: string; s: string }; Returns: boolean }
      recheck_all: { Args: Record<PropertyKey, never>; Returns: Json }
      recheck_covers: { Args: { p_school: string }; Returns: Json }
      record_application_documents: {
        Args: { p_reference: string; p_slug: string }
        Returns: Json
      }
      record_application_test_result: {
        Args: { p_application_id: string; p_result: string }
        Returns: undefined
      }
      // Kept by hand: a warning is a message (p_request) or words on how the
      // family was told (p_told_another_way), so one of the two is null.
      record_attendance_warning: {
        Args: {
          p_band: string
          p_request: string | null
          p_rule: string
          p_student: string
          p_told_another_way: string | null
        }
        Returns: string
      }
      record_book_list: {
        Args: { p_class_level_id: string; p_list_id: string; p_school_id: string }
        Returns: number
      }
      draw_entry_on_screen: {
        Args: { p_draw_id: string; p_number: string; p_present?: string; p_reason?: string; p_video: string }
        Returns: string
      }
      // tap is null for a tap sent without an id.
      record_bus_taps: {
        Args: { p_school: string; p_taps: Json }
        Returns: {
          answer: string
          done: boolean
          tap: string | null
        }[]
      }
      record_calendar_file: { Args: { p_file: string; p_session: string }; Returns: number }
      record_consent_paper: {
        Args: {
          p_adult: boolean | null
          p_agree: boolean
          p_file: string
          p_language: string
          p_revision: number
          p_signed_on: string
          p_student: string
          p_version: number
          p_who: string
        }
        Returns: string
      }
      record_early_collection: {
        Args: {
          p_id_checked: string | null
          p_parent: string | null
          p_person: string | null
          p_student: string
        }
        Returns: string
      }
      record_entry_draw: {
        Args: {
          p_draw_id: string
          p_held_at: string
          p_order: string[]
          p_present?: string
          p_reason?: string
          p_video: string
        }
        Returns: string
      }
      record_entry_originals: {
        Args: { p_application_id: string; p_kinds: string[] }
        Returns: number
      }
      record_feedback_picture: {
        Args: { p_days: number; p_feedback: string; p_path: string; p_sha256: string; p_writer: string }
        Returns: boolean
      }
      record_note_checks: {
        Args: { p_application: string; p_student: string; s: string }
        Returns: undefined
      }
      record_note_current_for_writer: {
        Args: { p_note: string }
        Returns: {
          about_on: string
          application_id: string | null
          body: string
          chain_id: string
          copy_at: string | null
          copy_document_id: string | null
          copy_memory_ids: string[]
          copy_state: string
          id: string
          noted_at: string
          replaced_at: string | null
          replaces_id: string | null
          request_key: string
          school_id: string
          source: string
          source_place: string | null
          student_id: string | null
          until_on: string | null
          writer_name: string
          writer_staff_id: string | null
          writer_user_id: string | null
        }
        SetofOptions: {
          from: "*"
          to: "record_notes"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      // Kept by hand: p_sent_by may be empty, as sent_by_staff_id may.
      record_signed_on_paper: {
        Args: { p_answer: string; p_file: string; p_notice: string; p_student: string }
        Returns: string
      }
      record_transfer_package_send: {
        Args: { p_issue_ids: string[]; p_school: string; p_sent_by: string | null; p_student: string; p_to_email: string }
        Returns: string
      }
      registers_open_on: {
        Args: { p_clock: string; p_day: string }
        Returns: {
          day: string
          section_id: string
          why: string
        }[]
      }
      remark_checks: {
        Args: { p_body: string; p_student: string; p_subject: string; s: string }
        Returns: undefined
      }
      remark_open_for_writer: {
        Args: { p_remark: string }
        Returns: {
          body: string
          changed_at: string | null
          id: string
          request_key: string
          school_id: string
          shared_at: string | null
          shared_by: string | null
          student_id: string
          subject_id: string | null
          writer_name: string
          writer_staff_id: string | null
          writer_user_id: string | null
          written_at: string
        }
        SetofOptions: {
          from: "*"
          to: "remarks"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      remove_collect_person: {
        Args: { p_person: string; p_who?: string | null }
        Returns: undefined
      }
      replace_timetable_add: {
        Args: {
          p_from: string
          p_group: string
          p_period: string
          p_room: string
          p_row: number
          p_school: string
          p_session: string
          p_staff: string
          p_to: string
          p_weekday: number
        }
        Returns: undefined
      }
      schedule_entry_draws:
        | {
            Args: { p_at: string; p_class_level_id: string; p_place: string; p_scheme_id: string }
            Returns: string[]
          }
        | {
            Args: { p_at: string; p_class_level_id: string; p_method: string; p_place: string; p_scheme_id: string }
            Returns: string[]
          }
      record_family_upload: {
        Args: { p_file_id: string; p_original_name: string; p_school_id: string; p_sha256: string }
        Returns: string
      }
      // Rahat's server only (the service role).
      record_pay_sheet: {
        Args: {
          p_file_name: string
          p_file_sha256: string
          p_key: string
          p_layout: Json
          p_month: string
          p_rows: Json
          p_school: string
        }
        Returns: { batch_id: string; saved: number; unchanged: number }[]
      }
      // Kept by hand: p_uploaded_by is null for a file Rahat makes on its
      // own, such as a leaving child's progress record; files.uploaded_by
      // allows it, and the generator types every argument as never empty.
      record_server_file: {
        Args: {
          p_content_type: string
          p_file_id: string
          p_original_name: string
          p_school_id: string
          p_sha256: string
          p_size_bytes: number
          p_storage_path: string
          p_uploaded_by: string | null
        }
        Returns: string
      }
      // Rahat's server only (the service role).
      record_signature: {
        Args: {
          p_agreed_words: string
          // Kept by hand as nullable: only a family's signature carries an
          // answer; the IP address and device may be unknown; a signature
          // without a photo places the typed name (migration 20261111060000).
          p_answer: string | null
          p_code_id: string
          p_device: string | null
          p_file: string
          p_image_file: string | null
          p_ip: string | null
          p_typed_name: string
        }
        Returns: boolean
      }
      record_upload: {
        Args: { p_file_id: string; p_original_name: string; p_school_id: string; p_sha256: string }
        Returns: string
      }
      record_visit: {
        Args: {
          p_from_screen?: string
          p_school_id: string
          p_screen: string
          p_subject_id?: string
          p_subject_kind?: string
        }
        Returns: boolean
      }
      registers_i_cover: {
        Args: Record<PropertyKey, never>
        Returns: {
          day: string
          section_id: string
          why: string
        }[]
      }
      registers_i_keep: { Args: Record<PropertyKey, never>; Returns: string[] }
      release_issued_document: { Args: { p_issue: string }; Returns: undefined }
      release_request: { Args: { p_request_id: string }; Returns: undefined }
      // Kept by hand: a child marked absent has no mark, and a test may have
      // no date and no term; Postgres records no nullability for a RETURNS
      // TABLE column.
      remark_child_results: {
        Args: { p_student: string }
        Returns: {
          conducted_on: string | null
          max_marks: number
          obtained_marks: number | null
          session_name: string
          status: string
          subject: string
          term_name: string | null
          test_id: string
          test_name: string
        }[]
      }
      // Kept by hand: class_label is empty for a brother or sister with no
      // open place in the current session (a LEFT join).
      remark_child_siblings: {
        Args: { p_student: string }
        Returns: {
          class_label: string | null
          full_name: string
          left_on: string | null
          leaving_reason: string | null
        }[]
      }
      remember: {
        Args: {
          p_about_on?: string
          p_application?: string
          p_body: string
          p_due_on?: string
          p_key: string
          p_kind: string
          p_section?: string
          p_side: string
          p_source_place?: string
          p_staff?: string
          p_student?: string
          s: string
        }
        Returns: string
      }
      remember_choice: { Args: { p_control: string; p_school_id: string; p_value: Json }; Returns: undefined }
      remind_notice: { Args: { p_notice_id: string }; Returns: number }
      remove_attendance_rule: { Args: { p_rule: string }; Returns: undefined }
      remove_calendar_day: { Args: { p_day: string }; Returns: undefined }
      remove_calendar_week: { Args: { p_week: string }; Returns: undefined }
      remove_from_recent: {
        Args: { p_school_id: string; p_subject_id: string; p_subject_kind: string }
        Returns: undefined
      }
      remove_record_note: { Args: { p_note: string }; Returns: string[] }
      rename_document: { Args: { p_document: string; p_title: string }; Returns: undefined }
      replace_timetable: {
        Args: { p_lessons: Json; p_school: string; p_session: string }
        Returns: Json
      }
      reply_to_notice: {
        Args: { p_notice_id: string; p_student_id: string; p_text: string }
        Returns: undefined
      }
      reply_to_request: {
        Args: {
          p_body: string
          p_choice?: string
          p_drafted?: boolean
          p_message_key: string
          p_request_id: string
        }
        Returns: string
      }
      // Kept by hand as nullable: null periods is the whole day, and the reason is optional (migration 20261115060000).
      report_absence: {
        Args: {
          p_ends: string
          p_key: string
          p_note?: string | null
          p_periods: string[] | null
          p_reason: string | null
          p_school: string
          p_staff: string
          p_starts: string
        }
        Returns: string
      }
      report_card_term_ok: { Args: { p_term: string; s: string }; Returns: boolean }
      report_cards_may_prepare: { Args: { p_student: string; s: string }; Returns: boolean }
      report_cards_to_show: {
        Args: { p_section: string }
        Returns: { cards: number; term_id: string; term_name: string }[]
      }
      // Called only inside the requests' functions (no grant to anyone).
      // Kept by hand: a Class teacher's row has no group, a subject teacher's no Section.
      request_child_staff: {
        Args: { p_student: string; s: string }
        Returns: {
          label: string
          sort_order: number
          staff_id: string
          via: string
          via_section_id: string | null
          via_teaching_group_id: string | null
        }[]
      }
      // Kept by hand as nullable: a department may say nothing of what it is
      // for; Postgres records no nullability for a RETURNS TABLE column.
      request_departments: {
        Args: { s: string }
        Returns: {
          department_id: string
          name: string
          purpose: string | null
          sort_order: number
        }[]
      }
      // Called only inside the requests' functions (no grant to anyone).
      request_family_on_rahat: { Args: { p_student: string; s: string }; Returns: boolean }
      request_is_from_family_of: {
        Args: { p_request: string; p_staff: string; s: string }
        Returns: boolean
      }
      request_late_from: { Args: { p_request: string; s: string }; Returns: string }
      // Called only inside the requests' functions (no grant to anyone).
      request_office_today: { Args: { s: string }; Returns: string[] }
      // Kept by hand: a row is a member of staff, the office or a child's family,
      // so only the columns its kind uses are filled; the office and a family
      // have no label.
      request_people: {
        Args: { p_side: string; p_student?: string; s: string }
        Returns: {
          kind: string
          label: string | null
          name: string
          sort_order: number
          staff_id: string | null
          student_id: string | null
          via: string
          via_section_id: string | null
          via_teaching_group_id: string | null
        }[]
      }
      // Called only inside the requests' functions (no grant to anyone).
      // Kept by hand: empty when the signed-in person is neither side.
      // Whom "Hand to" may offer on a department's open request (20261222060000).
      request_hand_to_today: { Args: { p_request_id: string }; Returns: string[] }
      request_side_of_me: { Args: { p_request_id: string }; Returns: string | null }
      // Called only inside the requests' functions (no grant to anyone).
      request_staff_today: {
        Args: { s: string }
        Returns: {
          label: string
          name: string
          staff_id: string
          staff_role: string
          user_id: string
        }[]
      }
      // Called only inside the requests' functions (no grant to anyone).
      // Kept by hand: empty for a recipient reached as a person.
      request_via_label: {
        Args: { p_group: string; p_section: string; p_via: string; s: string }
        Returns: string | null
      }
      // Called only inside the requests' functions (no grant to anyone).
      // Kept by hand: empty for a parent with no confirmed link to the child.
      request_writer_name: {
        Args: { p_as: string; p_student: string; s: string }
        Returns: string | null
      }
      requests_i_see: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Called only by the clock, as the service role; a typed entry here is not a grant.
      requests_upkeep: { Args: Record<PropertyKey, never>; Returns: Json }
      resolve_comment: { Args: { p_comment: string }; Returns: undefined }
      restore_document: { Args: { p_document: string }; Returns: undefined }
      result_sections_i_see: { Args: { p_school_id: string }; Returns: string[] }
      rulebook_line_is_mine: {
        Args: { p_code: string; p_kind: string; p_school: string }
        Returns: boolean
      }
      // Kept by hand: the day counted up to, "close" and the source may be
      // left empty (the school year's last day, 5 days, none).
      salary_question_contact:
        | { Args: { p_asker: string; s: string }; Returns: string }
        | { Args: { p_asker: string; p_besides: string; s: string }; Returns: string }
      salary_question_finance: { Args: { p_asker: string; p_besides: string; s: string }; Returns: string }
      // Kept by hand: empty for a caller who may not send a request at the school.
      salary_question_needed_by: { Args: { s: string }; Returns: string | null }
      save_attendance_rule: {
        Args: {
          p_class_level: string
          p_close_days: number | null
          p_counted_until: string | null
          p_min_percent: number
          p_session: string
          p_set_by: string
          p_source: string | null
        }
        Returns: string
      }
      save_calendar_days: {
        Args: { p_days: Json; p_file?: string; p_session: string }
        Returns: string[]
      }
      save_calendar_week: {
        Args: { p_class_level: string | null; p_saturdays: string; p_session: string }
        Returns: string
      }
      // Kept by hand: a club may have no line yet, and no limit of places.
      save_club_details: {
        Args: { p_about: string | null; p_classes: string[]; p_club: string; p_learns: string | null; p_places: number | null }
        Returns: undefined
      }
      save_document: {
        Args: { p_body: Json; p_document: string; p_name?: string; p_seen_version: number }
        Returns: number
      }
      // Called only inside the documents functions (no grant to anyone).
      save_document_version_unchecked: {
        Args: {
          p_body: Json
          p_by: string
          p_document: string
          p_name: string
          p_school_id: string
        }
        Returns: number
      }
      // Kept by hand: p_part_key and p_unsure may be null (not sure, or sorted), which the generator cannot see.
      save_file_sort: {
        Args: {
          p_document: string
          p_leaver: string
          p_part_key: string | null
          p_pieces: Json
          p_reason: string
          p_school: string
          p_unsure: string | null
          p_version: number
        }
        Returns: boolean
      }
      save_file_sort_on: {
        Args: {
          p_document: string
          p_leaver: string
          p_part_key: string
          p_pieces: Json
          p_reason: string
          p_school: string
          p_today: string
          p_unsure: string
          p_version: number
        }
        Returns: boolean
      }
      save_layout_draft: {
        Args: {
          p_body: Json
          p_example_file_id?: string
          p_kind: string
          p_name: string
          p_replaces?: string
          p_school_id: string
          p_source: string
          p_unplaced?: Json
        }
        Returns: string
      }
      save_next_year_list: { Args: { p_list: string }; Returns: undefined }
      save_signature_image: {
        Args: { p_file_id: string; p_school_id: string }
        Returns: string
      }
      say_not_riding: {
        Args: { p_day: string; p_school: string; p_student: string; p_trips: string[] }
        Returns: undefined
      }
      school_board: { Args: { p_board: string }; Returns: string }
      school_grade_bands_ok: { Args: { p_stages: Json }; Returns: boolean }
      school_days_late: { Args: { p_from: string; p_today: string; s: string }; Returns: number }
      school_exists: { Args: { p_slug: string }; Returns: boolean }
      save_entry_scheme: {
        Args: { p_part: string; p_school_id: string; p_session_id: string; p_value: Json }
        Returns: string
      }
      school_day_begun: { Args: { p_at: string; p_school: string }; Returns: boolean }
      school_open_on: { Args: { p_day: string; p_school: string }; Returns: boolean }
      // Called only by the applying of the plan, on its own connection; a typed entry here is not a grant.
      school_who_for: { Args: { p_school: string }; Returns: Json }
      schools_i_admin: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_arrange: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_hold: { Args: { p_code: string }; Returns: string[] }
      schools_i_keep_fees: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_keep_library: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_keep_transport: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_pay: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_principal: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_read_child_leaves: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_record_health: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_see_pay: { Args: Record<PropertyKey, never>; Returns: string[] }
      school_setting_is_valid: { Args: { setting: string; value: Json }; Returns: boolean }
      school_slides_template: {
        Args: { p_school_id: string }
        Returns: { body: Json; document_id: string; title: string }[]
      }
      school_slug_is_allowed: { Args: { slug: string }; Returns: boolean }
      schools_i_read_leaving_children: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_i_ride_for: { Args: Record<PropertyKey, never>; Returns: string[] }
      schools_whose_buses_i_see: { Args: Record<PropertyKey, never>; Returns: string[] }
      section_children_collected_early: {
        Args: { p_day: string; p_section: string }
        Returns: { collected_at: string; student_id: string }[]
      }
      section_children_on_leave: {
        Args: { p_day: string; p_section: string }
        Returns: { student_id: string }[]
      }
      section_label: {
        Args: { class_name: string; class_short_name: string; section_name: string }
        Returns: string
      }
      sections_i_am_reminded_of: { Args: Record<PropertyKey, never>; Returns: string[] }
      sections_i_arrange: { Args: Record<PropertyKey, never>; Returns: string[] }
      sections_i_timetable: { Args: Record<PropertyKey, never>; Returns: string[] }
      sections_closed_to_me: { Args: { p_code: string }; Returns: string[] }
      sections_in_scope: { Args: { p_code: string }; Returns: string[] }
      sections_in_scope_list: { Args: { p_code: string }; Returns: string[] }
      seed_default_departments: { Args: { s: string }; Returns: undefined }
      seed_default_leave_types: { Args: { s: string }; Returns: undefined }
      seed_default_responsibilities: { Args: { s: string }; Returns: undefined }
      seed_default_staff_designations: { Args: { s: string }; Returns: undefined }
      seed_default_staff_kinds: { Args: { s: string }; Returns: undefined }
      send_back_issue_request: {
        Args: { p_reply: string; p_request: string }
        Returns: undefined
      }
      send_back_report_card: {
        Args: { p_reply: string; p_request: string }
        Returns: undefined
      }
      send_document_to_be_issued: {
        Args: {
          p_document: string
          p_kind: string
          p_note?: string
          p_student: string
          p_title: string
        }
        Returns: string
      }
      send_feedback: {
        Args: { p_key: string; p_school: string; p_side: string; p_words: string }
        Returns: string
      }
      send_fit_request: { Args: { p_key: string; p_school: string; p_words: string }; Returns: string }
      send_for_issue: {
        Args: { p_kind: string; p_note?: string; p_section: string; p_title: string }
        Returns: string
      }
      send_for_signing: {
        Args: { p_completes: string; p_issue: string; p_show_family?: boolean; p_signers: Json }
        Returns: string
      }
      send_note_telling: {
        Args: { p_telling: string; p_words: string }
        Returns: undefined
      }
      send_pattern_telling: {
        Args: { p_telling: string; p_words: string }
        Returns: undefined
      }
      send_notice: {
        Args: {
          p_asks_reply?: boolean
          p_audience: string
          p_body?: string
          p_due_on?: string
          p_lead_days?: number
          p_request_key: string
          p_school_id: string
          p_targets: string[]
          p_title: string
          p_urgent?: boolean
        }
        Returns: {
          no_sign_in_count: number
          notice_id: string
          recipient_count: number
        }[]
      }
      send_notice_carrying: {
        Args: { p_asks_file?: string; p_asks_reply?: boolean; p_audience: string; p_body?: string; p_due_on?: string; p_families_sign?: number; p_issue_id?: string; p_lead_days?: number; p_request_key: string; p_school_id: string; p_targets: string[]; p_template_id?: string; p_title: string; p_urgent?: boolean }
        Returns: {
          no_sign_in_count: number
          notice_id: string
          recipient_count: number
        }[]
      }
      send_notice_with_files: {
        Args: { p_asks_file?: string; p_asks_reply?: boolean; p_audience: string; p_body?: string; p_due_on?: string; p_families_sign?: number; p_files: string[]; p_issue_id?: string; p_lead_days?: number; p_request_key: string; p_school_id: string; p_targets: string[]; p_title: string; p_urgent?: boolean }
        Returns: {
          no_sign_in_count: number
          notice_id: string
          recipient_count: number
        }[]
      }
      send_question_after_leaving: {
        Args: {
          p_body: string
          p_drafted?: boolean
          p_request_key: string
          p_school_id: string
          p_title: string
        }
        Returns: {
          recipient_label: string | null
          recipient_name: string
          request_id: string
        }[]
      }
      send_report_cards: {
        Args: { p_note?: string; p_section: string; p_students: string[]; p_term: string }
        Returns: number
      }
      // Kept by hand: the office and a family are written to with no member of
      // staff, and have no label.
      send_request: {
        Args: {
          p_about_on?: string
          p_about_section_id?: string
          p_about_student_id?: string
          p_body: string
          p_closes_by?: string
          p_drafted?: boolean
          p_kind: string
          p_needed_by?: string
          p_request_key: string
          p_school_id: string
          p_side: string
          p_title: string
          p_to_department_id?: string
          p_to_job?: string
          p_to_kind: string
          p_to_staff_id: string | null
        }
        Returns: {
          recipient_label: string | null
          recipient_name: string
          request_id: string
        }[]
      }
      // Kept by hand as nullable: a notice may have no deadline and is
      // rarely withdrawn.
      sent_notices: {
        Args: { s: string }
        Returns: {
          asks_reply: boolean
          audience: string
          audience_label: string
          done_count: number
          due_on: string | null
          level: string
          no_sign_in_count: number
          notice_id: string
          recipient_count: number
          reply_count: number
          sent_at: string
          title: string
          withdrawn_at: string | null
        }[]
      }
      separate_entry_twins: { Args: { p_twin_set: string }; Returns: undefined }
      // Called only inside my_abilities() and staff_abilities_guard() (no grant to anyone); nullable by hand:
      // null while the Section's year is not over (#1741).
      section_year_over: { Args: { p_section: string }; Returns: string | null }
      set_admission_code: {
        Args: { p_code_hash: string; p_reference: string; p_replace: boolean; p_slug: string }
        Returns: Json
      }
      // p_staff null: nobody has the job.
      set_bus_crew: {
        Args: {
          p_bus: string
          p_from: string
          p_job: string
          p_reason?: string
          p_staff: string | null
          p_until?: string
        }
        Returns: undefined
      }
      set_bus_stop_times: {
        Args: {
          p_from: string
          p_reason?: string
          p_stop: string
          p_times: Json
          p_until?: string
        }
        Returns: undefined
      }
      set_child_id: {
        Args: { p_kind: string; p_school: string; p_student: string; p_value: string }
        Returns: string
      }
      set_document_settings: {
        Args: {
          p_font: string
          p_letterhead?: Json
          p_logo_file_id?: string
          p_number_prefix: string
          p_school_id: string
        }
        Returns: undefined
      }
      set_exam_marks_due: { Args: { p_day: string; p_marks_due: string | null }; Returns: string }
      set_family_consent_contact: {
        Args: { p_email: string | null; p_phone: string | null; p_school: string; p_staff: string }
        Returns: undefined
      }
      set_grade_bands: {
        Args: { p_bands: Json; p_school_id: string; p_stage: string }
        Returns: undefined
      }
      set_group_children: { Args: { p_children: string[]; p_group_id: string }; Returns: Json }
      set_homework: {
        Args: { p_body: string; p_due_on: string; p_files?: string[]; p_groups: string[]; p_key: string }
        Returns: string[]
      }
      // Reachable only through the service-role client (Rahat's server records
      // JEV's level); a typed entry here is not a grant.
      set_leave_staff_days: {
        Args: {
          p_days: number | null
          p_school: string
          p_staff: string
          p_taken_before: number
          p_type: string
          p_year_starts_on: string
        }
        Returns: undefined
      }
      set_leave_holidays: { Args: { p_counts: boolean; p_school: string }; Returns: string | null }
      set_leave_year: { Args: { p_month: number | null; p_school: string }; Returns: string | null }
      set_next_year_place: {
        Args: { p_list: string; p_outcome: string; p_student: string; p_to_section?: string }
        Returns: undefined
      }
      set_notice_level: {
        Args: {
          p_confidence: number
          p_fell_back: boolean
          p_level: string
          p_model: string
          p_notice_id: string
        }
        Returns: undefined
      }
      // p_bus null: the route does not run.
      set_route_bus: {
        Args: {
          p_bus: string | null
          p_from: string
          p_reason?: string
          p_route: string
          p_until?: string
        }
        Returns: undefined
      }
      // Kept by hand as nullable: null clears the template (migration 20261112200000).
      set_school_slides_template: {
        Args: { p_document: string | null; p_school_id: string }
        Returns: undefined
      }
      // Kept by hand as nullable: null clears the colour (migration 20261112200000).
      set_slides_heading_colour: {
        Args: { p_colour: string | null; p_school_id: string }
        Returns: undefined
      }
      // Kept by hand as nullable: no post takes the post away.
      set_student_group_post: { Args: { p_member: string; p_post: string | null }; Returns: undefined }
      share_document: {
        Args: { p_access: string; p_document: string; p_user: string }
        Returns: undefined
      }
      // Kept by hand, for the same reason as parent_notices.
      share_progress_cards: {
        Args: { p_section: string; p_term: string }
        Returns: number
      }
      share_section_remarks: { Args: { p_section: string }; Returns: number }
      share_with_families: {
        Args: { p_section: string; p_term?: string }
        Returns: { shared_remarks: number; shown_cards: number }[]
      }
      signed_copy_readable: {
        Args: { p_copy: string }
        Returns: boolean
      }
      // Rahat's server only (the service role).
      signing_certificate: {
        Args: {
          // Kept by hand as nullable: a staff signing's certificate or a
          // family's copy's, never both (migration 20261111060000).
          p_copy: string | null
          p_signing: string | null
        }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          account_email: string | null
          agreed_words: string
          answer: string | null
          checked_by: string
          device: string | null
          image_used: boolean
          ip: string | null
          place: number
          role_label: string
          sha256: string
          signed_at: string
          typed_name: string
        }[]
      }
      // Rahat's server only (the service role).
      signing_code_check: {
        Args: {
          p_code: string
          // Kept by hand as nullable: a staff signer's place or a family's
          // copy, never both (migration 20261111060000).
          p_copy: string | null
          p_signer: string | null
          p_user: string
        }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          code_id: string | null
          outcome: string
        }[]
      }
      // Rahat's server only (the service role).
      signing_code_make: {
        Args: {
          p_code_hash: string
          p_code_id: string
          // Kept by hand as nullable: a code is for a staff signer's place or
          // a family's copy, never both (migration 20261111060000).
          p_copy: string | null
          p_signer: string | null
          p_user: string
        }
        Returns: number | null
      }
      // Called only inside the signing functions (no grant to anyone).
      signing_file_fresh: {
        Args: { p_file: string; s: string }
        Returns: boolean
      }
      // Called only inside the signing functions (no grant to anyone).
      signing_guardian_of: {
        Args: { s: string; stu: string; u: string }
        Returns: boolean
      }
      signing_page: {
        Args: { p_signing: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          completes: string
          issue_id: string
          issued_on: string
          kind: string
          latest_path: string | null
          my_signer_id: string | null
          my_turn: boolean
          number: string
          school_id: string
          sent_at: string
          sent_by: string | null
          sent_by_name: string | null
          signers: Json
          signing_id: string
          status: string
          title: string
        }[]
      }
      signing_place_holder: { Args: { p_signer: string }; Returns: string }
      signing_place_next_holder: {
        Args: { p_left: string; p_on: string; p_signer: string }
        Returns: string
      }
      // Rahat's server only (the service role).
      signing_printed: {
        Args: { p_boxes?: Json; p_file: string; p_signing: string }
        Returns: undefined
      }
      signing_reaches_me: {
        Args: { p_signing: string }
        Returns: boolean
      }
      // Called only inside the signing functions (no grant to anyone).
      signing_server_pdf: {
        Args: { p_file: string; s: string }
        Returns: boolean
      }
      // Called only inside the signing functions (no grant to anyone).
      signing_staff_today: {
        Args: { s: string; u: string }
        Returns: boolean
      }
      signings_passed_for_me: {
        Args: { p_school_id: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          issue_id: string
          number: string
          role_label: string | null
          sent_at: string
          sent_by_name: string | null
          signing_id: string
          title: string
          waiting_for: string
        }[]
      }
      signings_waiting_for_me: {
        Args: { p_school_id: string }
        Returns: {
          // Kept by hand as nullable: a function's columns carry no "may be empty".
          issue_id: string
          number: string
          role_label: string | null
          sent_at: string
          sent_by_name: string | null
          signing_id: string
          title: string
          waiting_for: string
        }[]
      }
      staff_away_until: { Args: { p_day: string; p_staff: string; s: string }; Returns: string | null }
      staff_has_joined: { Args: { s: string }; Returns: boolean }
      // Kept by hand as nullable: as parent_meetings, and only the organiser
      // is given whom they invited and who can't come.
      staff_i_approve_leave: { Args: Record<PropertyKey, never>; Returns: string[] }
      // Kept by hand as nullable: each kind of row fills only its own columns.
      staff_leaving_stands:
        | {
            Args: { p_school: string; p_staff: string }
            Returns: {
              dept_id: string | null
              group_id: string | null
              item: string
              on_day: string | null
              period_id: string | null
              person_id: string | null
              ref: string | null
              takers: string[]
              title: string | null
              until_day: string | null
            }[]
          }
        | {
            Args: { p_day: string | null; p_school: string; p_staff: string }
            Returns: {
              dept_id: string | null
              group_id: string | null
              item: string
              on_day: string | null
              period_id: string | null
              person_id: string | null
              ref: string | null
              takers: string[]
              title: string | null
              until_day: string | null
            }[]
          }
      staff_may_add_health_note: { Args: { p_student: string }; Returns: boolean }
      staff_letters_being_written: {
        Args: { s: string }
        Returns: { document_id: string; mine: boolean; staff_id: string; writer: string }[]
      }
      staff_may_add_medical_visit: {
        Args: { p_student: string }
        Returns: boolean
      }
      staff_meetings: {
        Args: { s: string }
        Returns: {
          cancelled_at: string | null
          cant_come: Json | null
          changed_at: string
          days_off: Json
          invited: Json | null
          invited_at: string
          link: string | null
          meeting_id: string
          mine: boolean
          minutes: number
          my_cant_come: string[]
          note: string
          organiser_left_on: string | null
          organiser_name: string
          place: string | null
          starts_at: string
          starts_on: string
          title: string
          until_on: string | null
          weekdays: number[]
        }[]
      }
      staff_notice_began: {
        Args: { p_last: string; p_school: string; p_staff: string; p_typing: boolean }
        Returns: string
      }
      staff_notices: {
        Args: { s: string }
        Returns: {
          audience: string
          audience_label: string
          body: string | null
          done_at: string | null
          due_on: string | null
          for_me: boolean
          lead_days: number | null
          level: string
          notice_id: string
          reminded_at: string | null
          sender_name: string
          sender_staff_id: string | null
          sent_at: string
          sent_by_me: boolean
          title: string
          withdrawn_at: string | null
          withdrawn_by_name: string | null
        }[]
      }
      staff_on_leave: {
        Args: { p_from: string; p_school: string; p_to: string }
        Returns: { ends_on: string; full_name: string; half: boolean; staff_id: string; starts_on: string }[]
      }
      staff_pattern_delete: { Args: { p_pattern: string }; Returns: undefined }
      staff_patterns_record: {
        Args: { p_found: Json; p_school: string; p_staff: string }
        Returns: number
      }
      staff_patterns_to_check: {
        Args: { p_limit: number }
        Returns: {
          registers: Json
          replies: Json
          school_id: string
          staff_id: string
          substitutions: Json
        }[]
      }
      staff_on_rahat_today: { Args: { p_staff: string; s: string }; Returns: boolean }
      start_arranging_again: { Args: { p_school_id: string }; Returns: undefined }
      start_entry_list_notice: { Args: { p_list_id: string }; Returns: boolean }
      staff_kind_codes_valid: { Args: { base_role: string; codes: string[] }; Returns: boolean }
      start_issue: {
        Args: {
          p_code_hash: string
          p_kind: string
          // Kept by hand as nullable: a school-wide document has no child, and
          // an issue need not name a layout, a working document or one it
          // replaces (migration 20261101200000).
          p_layout: string | null
          p_replaces: string | null
          p_school_id: string
          p_source_document: string | null
          p_student: string | null
          p_term?: string
          p_title: string
        }
        Returns: {
          id: string
          issued_on: string
          number: string
        }[]
      }
      start_signed_copy: {
        Args: { p_notice: string; p_student: string }
        Returns: string
      }
      stop_changing_my_screens: { Args: { p_school_id: string }; Returns: undefined }
      stop_club_round: { Args: { p_round: string }; Returns: undefined }
      stops_i_ride: { Args: Record<PropertyKey, never>; Returns: string[] }
      subject_department_staff: {
        Args: { s: string }
        Returns: { is_head: boolean; staff_id: string; subject_id: string }[]
      }
      submit_admission_application: {
        Args: { p_application: Json; p_slug: string }
        Returns: Json
      }
      switch_direct_sending: {
        Args: { p_on: boolean; p_school: string }
        Returns: boolean
      }
      sync_section_teaching: { Args: { p_section: string }; Returns: undefined }
      sync_student_subjects: { Args: { p_session: string; p_student: string }; Returns: undefined }
      take_back_attendance_mark: { Args: { p_mark: string }; Returns: Json }
      take_back_certificate_request: {
        Args: { p_request: string }
        Returns: undefined
      }
      take_back_child_leaving: { Args: { p_notice: string }; Returns: undefined }
      take_back_house_points: { Args: { p_entry: string }; Returns: undefined }
      take_back_issue_request: { Args: { p_request: string }; Returns: undefined }
      take_back_leaving_notice: { Args: { p_notice: string }; Returns: undefined }
      take_back_not_riding: {
        Args: { p_day: string; p_school: string; p_student: string; p_trip: string }
        Returns: undefined
      }
      take_child_off_bus: {
        Args: {
          p_last: string
          p_reason?: string
          p_student: string
          p_trips: string[]
          p_until?: string
        }
        Returns: undefined
      }
      tap_to_complete: {
        Args: { p_signing: string }
        Returns: undefined
      }
      // Kept by hand: empty for anyone who is not on the Rahat team today.
      timetable_leave_plans: {
        Args: { p_school: string }
        Returns: {
          ended_on: string | null
          from_on: string
          id: string
          lesson_ids: string[]
          staff_id: string
          teaching_group_id: string | null
          to_on: string
        }[]
      }
      timetable_notice_plans: {
        Args: { p_school: string }
        Returns: {
          from_on: string
          id: string
          leaver_id: string
          made_lessons: string[]
          staff_id: string
          teaching_group_id: string | null
          whole_lessons: string[]
        }[]
      }
      team_answer_fit_request: { Args: { p_kind: string; p_request: string; p_words: string }; Returns: undefined }
      team_feedback: {
        Args: { p_school: string }
        Returns: {
          id: string
          sent_at: string
          side: string
          words: string
          writer_name: string
          writer_role: string
        }[]
      }
      team_feedback_answer: {
        Args: { p_answer: string | null; p_group: string; p_school: string | null }
        Returns: undefined
      }
      team_feedback_issue: { Args: { p_group: string; p_url: string | null }; Returns: undefined }
      team_feedback_place: { Args: { p_group: string | null; p_piece: string }; Returns: undefined }
      // Kept by hand: null when there is no such review.
      team_feedback_review: { Args: { p_review: string }; Returns: Json }
      team_feedback_reviews: { Args: Record<PropertyKey, never>; Returns: Json }
      // Answers nothing to anyone outside the Rahat team (42501, fit_team_only).
      team_fit_requests: {
        Args: Record<PropertyKey, never>
        Returns: {
          answers: Json
          asker_name: string
          cards: Json
          id: string
          // Kept by hand: null when no reading found a protective rule, or Rahat wrote nothing.
          not_possible: string | null
          rahat_words: string | null
          readings: number
          school_id: string
          school_name: string
          school_slug: string
          sent_at: string
          state: string
          updated_at: string
          words: string
        }[]
      }
      team_member_name: { Args: Record<PropertyKey, never>; Returns: string | null }
      team_rahat_updates: {
        Args: { p_school: string }
        Returns: {
          for_whom: string
          id: string
          release: string
          released_at: string
          title: string
          words: string
        }[]
      }
      team_release_update: {
        Args: { p_for: string; p_key: string; p_release: string; p_school: string; p_title: string; p_words: string }
        Returns: string
      }
      // Kept by hand: case_id and case_opened_at are empty for a school with
      // no case file open. Answers the Rahat team only; nothing for anyone else.
      team_schools: {
        Args: Record<PropertyKey, never>
        Returns: {
          case_id: string | null
          case_opened_at: string | null
          name: string
          school_id: string
          slug: string
        }[]
      }
      // Kept by hand: a child in no Section today has none and no roll number,
      // and the last day and the post are empty unless there is one; Postgres
      // records no nullability for a RETURNS TABLE column.
      student_group_children: {
        Args: { p_group: string }
        Returns: {
          admission_no: string | null
          full_name: string
          member_id: string
          post: string | null
          roll_no: string | null
          section_id: string | null
          student_id: string
          valid_from: string
          valid_to: string | null
        }[]
      }
      student_group_sizes: { Args: { p_school: string }; Returns: { children: number; group_id: string }[] }
      student_groups_i_lead: { Args: Record<PropertyKey, never>; Returns: string[] }
      team_thank_for_update: {
        Args: { p_group: string; p_update: string }
        Returns: undefined
      }
      team_update_feedback: {
        Args: { p_update: string }
        Returns: {
          answer: string
          group_id: string
          linked: boolean
          senders: number
          title: string
        }[]
      }
      teaches_group: { Args: { g: string }; Returns: boolean }
      // Kept by hand: the words are optional.
      tell_child_leave: {
        Args: {
          p_ends: string
          p_key: string
          p_note: string | null
          p_reason: string | null
          p_school: string
          p_starts: string
          p_student: string
        }
        Returns: string
      }
      // Rahat's server only (granted to service_role alone).
      tell_parent_direct_open: { Args: { s: string }; Returns: boolean }
      // Rahat's server only (granted to service_role alone).
      tell_parent_record: {
        Args: {
          p_answers?: Json
          p_checked_by: string
          p_note: string
          p_send?: boolean
          p_verdict: string
          p_words?: string
        }
        Returns: {
          telling_id: string
          telling_state: string
        }[]
      }
      // Kept by hand: the new school is optional.
      tell_school_child_leaving: {
        Args: {
          p_key: string
          p_last_day: string
          p_new_school: string | null
          p_reason: string
          p_school: string
          p_student: string
        }
        Returns: string
      }
      telling_should_not_have_gone: {
        Args: { p_telling: string }
        Returns: undefined
      }
      // Kept by hand: the class average is empty below five marks.
      test_average: {
        Args: { p_test: string }
        Returns: {
          class_average: number | null
          marks_entered: number
        }[]
      }
      test_blanks: { Args: { p_test: string }; Returns: number }
      test_children_closed_to_me: { Args: { p_test: string }; Returns: string[] }
      tests_i_mark: { Args: Record<PropertyKey, never>; Returns: string[] }
      tests_published: { Args: Record<PropertyKey, never>; Returns: string[] }
      transfer_cover_data: { Args: { p_school: string; p_student: string }; Returns: Json }
      transfer_cover_parts: {
        Args: { p_school: string; p_student: string }
        Returns: {
          id: string
          issued_on: string
          kind: string
          number: string
          shown_at: string
          title: string
        }[]
      }
      // Kept by hand: replaces is empty when no printed cover is replaced.
      transfer_cover_wanted: {
        Args: { p_school: string; p_student: string }
        Returns: {
          replaces: string | null
          wanted: boolean
        }[]
      }
      transfer_is_tc_title: { Args: { p_title: string }; Returns: boolean }
      transfer_issue_is_tc: {
        Args: { p_layout: string; p_student: string; p_title: string }
        Returns: boolean
      }
      transfer_issue_shown: { Args: { p_issue: string }; Returns: undefined }
      transfer_ids_missing: {
        Args: { p_school: string; p_student: string }
        Returns: string[]
      }
      transfer_issue_start: {
        Args: { p_code_hash: string; p_kind: string; p_school: string; p_student: string }
        Returns: {
          id: string
          issued_on: string
          number: string
        }[]
      }
      transfer_issues_unshown: {
        Args: { p_limit: number }
        Returns: {
          issue_id: string
        }[]
      }
      // Kept by hand: admission_id is empty for a leaving only his family
      // has told (no admission ended yet).
      transfer_last_day: {
        Args: { p_school: string; p_student: string }
        Returns: {
          admission_id: string | null
          last_day: string
          recorded: boolean
          since: string
        }[]
      }
      // Kept by hand: issue_id, number and issued_on are empty for a part
      // with no standing issue (a LEFT join); Postgres records no
      // nullability for a RETURNS TABLE column.
      transfer_package: {
        Args: { p_school: string; p_student: string }
        Returns: {
          applies: boolean
          issue_id: string | null
          issued_on: string | null
          last_day: string
          number: string | null
          part: string
          ready: boolean
          recorded: boolean
        }[]
      }
      transfer_package_for_family: {
        Args: { p_school: string; p_student: string }
        Returns: {
          applies: boolean
          issue_id: string | null
          issued_on: string | null
          last_day: string
          number: string | null
          part: string
          ready: boolean
          recorded: boolean
        }[]
      }
      transfer_package_rows: {
        Args: { p_family: boolean; p_school: string; p_student: string }
        Returns: {
          applies: boolean
          issue_id: string | null
          issued_on: string | null
          last_day: string
          number: string | null
          part: string
          ready: boolean
          recorded: boolean
        }[]
      }
      transfer_packages_due: {
        Args: { p_limit: number }
        Returns: {
          kind: string
          last_day: string
          school_id: string
          student_id: string
        }[]
      }
      transfer_progress_data: { Args: { p_school: string; p_student: string }; Returns: Json }
      // Kept by hand: tc_number and tc_issued_on are empty while no
      // transfer certificate stands (a LEFT join).
      transfer_udise_waiting: {
        Args: { p_school: string }
        Returns: {
          full_name: string
          last_day: string
          student_id: string
          tc_issued_on: string | null
          tc_number: string | null
        }[]
      }
      transport_on: { Args: { s: string }; Returns: boolean }
      unlock_document: { Args: { p_document: string }; Returns: undefined }
      unpin_page: { Args: { p_pin: string }; Returns: undefined }
      unrecorded_feedback_pictures: { Args: { p_limit?: number }; Returns: string[] }
      unshare_document: { Args: { p_document: string; p_user: string }; Returns: undefined }
      verify_document: {
        Args: { p_code: string }
        Returns: {
          issued_on: string
          kind: string
          number: string
          // Kept by hand as nullable: empty while no correction replaced it.
          replaced_by: string | null
          school_name: string
          signed_copies: Json
          status: string
        }[]
      }
      withdraw_absence: { Args: { p_absence: string }; Returns: undefined }
      withdraw_child_leave: { Args: { p_back_on?: string; p_leave: string }; Returns: undefined }
      withdraw_fit_request: { Args: { p_request: string }; Returns: undefined }
      withdraw_leave: { Args: { p_leave: string }; Returns: undefined }
      withdraw_notice: { Args: { p_notice_id: string }; Returns: undefined }
      withdraw_request: { Args: { p_request_id: string }; Returns: undefined }
      withdraw_signing: {
        Args: { p_signing: string }
        Returns: undefined
      }
      withdraw_student: {
        Args: { p_on: string; p_reason: string; p_student_id: string }
        Returns: undefined
      }
      write_handover_note: {
        Args: { p_body: string; p_part: string; p_ref: string; p_school: string }
        Returns: undefined
      }
      // Called only inside write_handover_note() (no grant to anyone).
      write_handover_note_on: {
        Args: { p_body: string; p_part: string; p_ref: string; p_school: string; p_today: string; p_user: string }
        Returns: undefined
      }
      write_progress_card: {
        Args: { p_areas: Json; p_seen: string | null; p_student: string; p_term: string }
        Returns: {
          card_id: string
          saved_at: string
        }[]
      }
      write_remark: {
        Args: { p_body: string; p_key: string; p_student: string; p_subject: string; s: string }
        Returns: string
      }
      write_report_card_entry: {
        Args: { p_body: string; p_field: string; p_student: string; p_term: string }
        Returns: undefined
      }
      writes_timetable_for_group: {
        Args: { p_group: string; p_school: string }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
