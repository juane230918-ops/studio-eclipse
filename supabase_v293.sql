-- STUDIO ECLIPSE v2.9.3 · ECLIPSE puede publicarse como carpeta (.zip con el .exe y sus .dll).
-- Se puede ejecutar varias veces. Las versiones que ya hay no cambian.
alter table public.versiones drop constraint if exists versiones_archivo_check;
alter table public.versiones add constraint versiones_archivo_check check (archivo ~ '^build-[0-9]+/[A-Za-z0-9._-]+\.(exe|zip)$');
