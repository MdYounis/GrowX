-- Migration: Add English fluency & learning interest columns to public.students
-- Stores per-student answers to:
-- 1. "Kya student fluently aur confidently English bol sakta hai?"
-- 2. "Kya aap fluently aur confidently English bolna seekhna chahte hain?" (when not already fluent)

alter table public.students
  add column if not exists speaks_english_fluently text not null default '',
  add column if not exists wants_to_learn_english text not null default '';
