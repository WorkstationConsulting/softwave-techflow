-- Undo migration 93: removes the Important list table (and anything people put in it). Nothing else in the database refers to it.
DROP TABLE IF EXISTS public.important_items;
