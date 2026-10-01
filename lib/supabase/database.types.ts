// The database's shape for TypeScript: every table and function in `public`.
// Made by `supabase gen types`, with a few entries kept by hand, each marked
// "Hand-added" or explained where it stands (chiefly four columns that can be
// empty, which the generator would type as never empty). Update it in the same
// pull request as the migration that changes the schema; the steps, and the
// list of what to keep, are in docs/operations.md, "Regenerating the database
// types".
// Compared with a fresh local regeneration on 2026-09-23 (37 migrations): it
// matched apart from those entries, column order and formatting. Step 4a
// (migration 20260929120000, 38 migrations) added its tables and functions by
// hand from a fresh generation on 2026-09-29, and step 4b (20260930120000, 39
// migrations) did the same on 2026-09-30.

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
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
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
      // Hand-added ahead of the production push (migration 20260922180000, step 3):
      // academic_sessions, class_levels, class_subjects, school_settings, sections,
      // session_terms and subjects, and schools.current_session_id. Copied from
      // `supabase gen types` run against the migrated schema, not typed by hand.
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
      assessments: {
        Row: {
          archived_at: string | null
          class_id: string
          conducted_on: string | null
          created_at: string
          id: string
          max_marks: number
          name: string
          school_id: string
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          class_id: string
          conducted_on?: string | null
          created_at?: string
          id?: string
          max_marks: number
          name: string
          school_id: string
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          class_id?: string
          conducted_on?: string | null
          created_at?: string
          id?: string
          max_marks?: number
          name?: string
          school_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "assessments_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "assessments_school_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance: {
        Row: {
          class_id: string
          created_at: string
          day: string
          division: string
          id: string
          notes: string | null
          school_id: string
          status: string
          student_id: string
          updated_at: string
        }
        Insert: {
          class_id: string
          created_at?: string
          day: string
          division: string
          id?: string
          notes?: string | null
          school_id: string
          status: string
          student_id: string
          updated_at?: string
        }
        Update: {
          class_id?: string
          created_at?: string
          day?: string
          division?: string
          id?: string
          notes?: string | null
          school_id?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "attendance_school_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_school_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      class_assignments: {
        Row: {
          class_id: string
          created_at: string
          id: string
          school_id: string
          staff_id: string
        }
        Insert: {
          class_id: string
          created_at?: string
          id?: string
          school_id: string
          staff_id: string
        }
        Update: {
          class_id?: string
          created_at?: string
          id?: string
          school_id?: string
          staff_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_assignments_class_school_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "class_assignments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "class_assignments_staff_id_school_id_fkey"
            columns: ["staff_id", "school_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      class_levels: {
        Row: {
          created_at: string
          division: string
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
          division?: string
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
          division?: string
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
      classes: {
        Row: {
          academic_year: string
          archived_at: string | null
          created_at: string
          division: string
          grade: number | null
          id: string
          name: string
          school_id: string
          section: string | null
          subject: string
          updated_at: string
        }
        Insert: {
          academic_year: string
          archived_at?: string | null
          created_at?: string
          division: string
          grade?: number | null
          id?: string
          name: string
          school_id: string
          section?: string | null
          subject: string
          updated_at?: string
        }
        Update: {
          academic_year?: string
          archived_at?: string | null
          created_at?: string
          division?: string
          grade?: number | null
          id?: string
          name?: string
          school_id?: string
          section?: string | null
          subject?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "classes_school_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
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
      enrollments: {
        Row: {
          class_id: string
          created_at: string
          division: string
          id: string
          position: number
          roll_no: string | null
          school_id: string
          status: string
          student_id: string
          updated_at: string
          valid_from: string | null
          valid_to: string | null
        }
        Insert: {
          class_id: string
          created_at?: string
          division: string
          id?: string
          position: number
          roll_no?: string | null
          school_id: string
          status?: string
          student_id: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Update: {
          class_id?: string
          created_at?: string
          division?: string
          id?: string
          position?: number
          roll_no?: string | null
          school_id?: string
          status?: string
          student_id?: string
          updated_at?: string
          valid_from?: string | null
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_class_id_school_id_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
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
      events: {
        Row: {
          action: string
          actor_id: string | null
          created_at: string
          entity_id: string | null
          entity_type: string
          id: number
          payload: Json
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
          payload?: Json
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
          payload?: Json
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
      guardians: {
        Row: {
          confidence: number | null
          created_at: string
          email: string | null
          entered_via: string | null
          full_name: string
          id: string
          phone: string | null
          school_id: string
          source: string | null
          updated_at: string
          user_id: string | null
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          confidence?: number | null
          created_at?: string
          email?: string | null
          entered_via?: string | null
          full_name: string
          id?: string
          phone?: string | null
          school_id: string
          source?: string | null
          updated_at?: string
          user_id?: string | null
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          confidence?: number | null
          created_at?: string
          email?: string | null
          entered_via?: string | null
          full_name?: string
          id?: string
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
      identity_claims: {
        Row: {
          claim_type: string
          confidence: number | null
          created_at: string
          division: string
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
          division: string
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
          division?: string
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
      marks: {
        Row: {
          assessment_id: string
          created_at: string
          division: string
          id: string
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
          division: string
          id?: string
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
          division?: string
          id?: string
          notes?: string | null
          obtained_marks?: number | null
          school_id?: string
          status?: string
          student_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "marks_assessment_school_fkey"
            columns: ["assessment_id", "school_id"]
            isOneToOne: false
            referencedRelation: "assessments"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "marks_school_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "marks_student_school_fkey"
            columns: ["student_id", "school_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id", "school_id"]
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
          value: Json
        }
        Insert: {
          created_at?: string
          id?: string
          key: string
          school_id: string
          updated_at?: string
          updated_by?: string | null
          value: Json
        }
        Update: {
          created_at?: string
          id?: string
          key?: string
          school_id?: string
          updated_at?: string
          updated_by?: string | null
          value?: Json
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
      // Hand-added (migration 20260930120000, step 4b): responsibility_assignments,
      // teaching_assignments, teaching_group_sections and teaching_groups, copied
      // from `supabase gen types` run against the migrated local schema.
      responsibility_assignments: {
        Row: {
          class_level_id: string | null
          code: string
          created_at: string
          id: string
          note: string | null
          school_id: string
          section_id: string | null
          staff_id: string
          subject_id: string | null
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        Insert: {
          class_level_id?: string | null
          code: string
          created_at?: string
          id?: string
          note?: string | null
          school_id: string
          section_id?: string | null
          staff_id: string
          subject_id?: string | null
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          class_level_id?: string | null
          code?: string
          created_at?: string
          id?: string
          note?: string | null
          school_id?: string
          section_id?: string | null
          staff_id?: string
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
            foreignKeyName: "responsibility_assignments_subject_id_school_id_fkey"
            columns: ["subject_id", "school_id"]
            isOneToOne: false
            referencedRelation: "subjects"
            referencedColumns: ["id", "school_id"]
          },
        ]
      }
      schools: {
        Row: {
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
      sections: {
        Row: {
          capacity: number | null
          class_level_id: string
          created_at: string
          division: string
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
          division?: string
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
          division?: string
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
      staff: {
        Row: {
          created_at: string
          designation_id: string | null
          email: string | null
          full_name: string | null
          id: string
          joined_on: string | null
          kind_id: string | null
          left_on: string | null
          onboarded_at: string | null
          role: string
          school_id: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          designation_id?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          joined_on?: string | null
          kind_id?: string | null
          left_on?: string | null
          onboarded_at?: string | null
          role: string
          school_id: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          designation_id?: string | null
          email?: string | null
          full_name?: string | null
          id?: string
          joined_on?: string | null
          kind_id?: string | null
          left_on?: string | null
          onboarded_at?: string | null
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
      staff_designations: {
        Row: {
          archived_at: string | null
          created_at: string
          id: string
          name: string
          school_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name: string
          school_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          archived_at?: string | null
          created_at?: string
          id?: string
          name?: string
          school_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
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
          reasons: Json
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
          reasons?: Json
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
          reasons?: Json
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
      student_claims: {
        Row: {
          confidence: number | null
          created_at: string
          division: string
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
          division: string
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
          division?: string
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
      student_guardians: {
        // The four confirmation columns are hand-added ahead of the production
        // push (migration 20260806120000). All four are nullable: a link is
        // born pending and stays that way until the parent answers. They carry
        // NO foreign key to auth.users by design — the stamp is a historical
        // fact that must survive the account — so nothing appears in
        // Relationships for them either.
        Row: {
          confirmed_at: string | null
          confirmed_by: string | null
          created_at: string
          denied_at: string | null
          denied_by: string | null
          division: string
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
          division: string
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
          division?: string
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
      students: {
        Row: {
          admission_no: string | null
          archived_at: string | null
          confidence: number | null
          created_at: string
          date_of_birth: string | null
          division: string
          entered_via: string | null
          father_name: string | null
          full_name: string
          id: string
          mother_name: string | null
          school_id: string
          source: string | null
          updated_at: string
          verified_at: string | null
          verified_by: string | null
        }
        Insert: {
          admission_no?: string | null
          archived_at?: string | null
          confidence?: number | null
          created_at?: string
          date_of_birth?: string | null
          division: string
          entered_via?: string | null
          father_name?: string | null
          full_name: string
          id?: string
          mother_name?: string | null
          school_id: string
          source?: string | null
          updated_at?: string
          verified_at?: string | null
          verified_by?: string | null
        }
        Update: {
          admission_no?: string | null
          archived_at?: string | null
          confidence?: number | null
          created_at?: string
          date_of_birth?: string | null
          division?: string
          entered_via?: string | null
          father_name?: string | null
          full_name?: string
          id?: string
          mother_name?: string | null
          school_id?: string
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
      verification_tasks: {
        Row: {
          claim_id: string | null
          created_at: string
          created_by: string | null
          details: Json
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
          details?: Json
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
          details?: Json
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
      vocab: {
        Row: {
          code: string
          created_at: string
          domain: string
          id: string
          label: string
          meta: Json
          school_id: string | null
          sort_order: number | null
        }
        Insert: {
          code: string
          created_at?: string
          domain: string
          id?: string
          label: string
          meta?: Json
          school_id?: string | null
          sort_order?: number | null
        }
        Update: {
          code?: string
          created_at?: string
          domain?: string
          id?: string
          label?: string
          meta?: Json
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
    }
    Views: {
      class_roster: {
        Row: {
          admission_no: string | null
          archived_at: string | null
          class_id: string | null
          confidence: number | null
          date_of_birth: string | null
          division: string | null
          enrollment_id: string | null
          father_name: string | null
          full_name: string | null
          id: string | null
          mother_name: string | null
          position: number | null
          roll_no: string | null
          school_id: string | null
          source: string | null
          verified_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_class_id_school_id_fkey"
            columns: ["class_id", "school_id"]
            isOneToOne: false
            referencedRelation: "classes"
            referencedColumns: ["id", "school_id"]
          },
          {
            foreignKeyName: "enrollments_school_id_fkey"
            columns: ["school_id"]
            isOneToOne: false
            referencedRelation: "schools"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      // Hand-added ahead of the production push (migration 20260805140000).
      // The push HAS since been applied (2026-08-05, all five parent
      // migrations), so a regeneration would now keep this rather than strip
      // it — the hand-edit is no longer load-bearing, only unverified against
      // generator formatting.
      //
      // Reachable ONLY through the service-role admin client — EXECUTE is
      // revoked from anon and authenticated, because it answers about somebody
      // else's account rather than the caller's own. A typed entry here is not
      // a grant; the grant lives in the migration.
      // Hand-added ahead of the production push (migration 20260929120000, step 4a):
      // the sign-in behind an address, or null; service role only.
      auth_account_id: { Args: { addr: string }; Returns: string | null }
      auth_account_exists: { Args: { addr: string }; Returns: boolean }
      commit_document_identity: {
        Args: {
          p_admission_normalized: string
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
      derive_division: { Args: { grade: number }; Returns: string }
      // Hand-added ahead of the production push (migration 20260806120000).
      // Nothing in TypeScript calls it: it exists so guardians_select_parent
      // can ask about student_guardians without the two parent policies
      // reading each other's table and recursing. Typed here because the
      // generator would list it — EXECUTE is granted to authenticated.
      guardian_has_confirmed_link: {
        Args: { gdn: string; sch: string }
        Returns: boolean
      }
      has_role: { Args: { roles: string[]; s: string }; Returns: boolean }
      in_division: { Args: { div: string; s: string }; Returns: boolean }
      // Hand-added: is_admin and is_school_staff (migration 20260922120000, step 2),
      // which step 2 did not add here; step 3 policies call them.
      // Hand-added (migration 20260929120000, step 4a): ends one account's sessions; service role only.
      auth_end_sessions: { Args: { target: string }; Returns: number }
      is_admin: { Args: { s: string }; Returns: boolean }
      is_guardian_of: { Args: { s: string; stu: string }; Returns: boolean }
      is_member: { Args: { s: string }; Returns: boolean }
      is_school_staff: { Args: { s: string }; Returns: boolean }
      // Hand-added ahead of the production push (migration 20260921120000).
      // section and grade are nullable columns on `classes`; Postgres records
      // no nullability for a RETURNS TABLE column, so a regeneration would type
      // them non-null and quietly undo this. The rest come from NOT NULL
      // columns through inner joins.
      parent_child_attendance: {
        Args: { stu: string }
        Returns: {
          day: string
          status: string
          class_label: string
          section: string | null
          subject: string
          grade: number | null
          academic_year: string
        }[]
      }
      // Hand-added ahead of the production push (migration 20260805130000);
      // that push was applied 2026-08-05, so this is now in production too.
      // class_label is nullable by construction — the enrolment join is a LEFT
      // join, so a child between enrolments has no current class.
      parent_children_display: {
        Args: Record<PropertyKey, never>
        Returns: {
          student_id: string
          school_id: string
          school_name: string
          class_label: string | null
        }[]
      }
      // Hand-added ahead of the production push (migration 20260806120000) —
      // the confirmation gate's three parent-facing functions.
      parent_confirm_child: { Args: { sch: string; stu: string }; Returns: boolean }
      parent_deny_links: { Args: { sch: string }; Returns: boolean }
      // class_label is nullable by construction, for the same reason
      // parent_children_display's is: the enrolment join is a LEFT join, so a
      // child between enrolments has no current class. Postgres records no
      // nullability for a RETURNS TABLE column, so a regeneration types every
      // one of these non-null and would quietly undo this — the trap
      // docs/operations.md, "Regenerating the database types", describes. The other four columns
      // come from inner joins and NOT NULL columns.
      parent_pending_confirmations: {
        Args: Record<PropertyKey, never>
        Returns: {
          school_id: string
          school_name: string
          student_id: string
          student_full_name: string
          class_label: string | null
        }[]
      }
      // Hand-added ahead of the production push (migration 20260922180000).
      // Hand-added (migration 20260929120000, step 4a): the permission catalogue as the database knows it.
      permission_code_is_known: { Args: { code: string }; Returns: boolean }
      school_setting_is_valid: {
        Args: { setting: string; value: Json }
        Returns: boolean
      }
      // Hand-added (migration 20260929120000, step 4a): callable by no one; the trigger on schools uses it.
      seed_default_staff_kinds: { Args: { s: string }; Returns: undefined }
      section_label: {
        Args: {
          class_name: string
          class_short_name: string
          section_name: string
        }
        Returns: string
      }
      // Hand-added (migration 20260930120000, step 4b): callable by no one; the
      // triggers on sections and class_subjects use it.
      sync_section_teaching: { Args: { p_section: string }; Returns: undefined }
      // Hand-added (migration 20260930120000, step 4b): whether the signed-in
      // person holds an open teaching assignment on a group. For step 5's policies.
      teaches_group: { Args: { g: string }; Returns: boolean }
    }
      // Hand-added (migration 20260929120000, step 4a): a kind's codes checked by the database.
      staff_kind_codes_valid: { Args: { codes: string[]; base_role: string }; Returns: boolean }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
