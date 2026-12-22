# Puesta en marcha (cuando el dueño lo apruebe, en este orden)
1. Crear el repositorio privado `eclipse-descargas` con un README.
2. Crear en GitHub dos claves *fine-grained* limitadas a ese repositorio: una de solo lectura (servidor) y otra de lectura y escritura (GitHub Actions del juego). Permiso: *Contents*. Apuntar cuándo caducan.
3. Supabase → SQL Editor: ejecutar `supabase_v220.sql`.
4. Supabase → Edge Functions: crear la función `eclipse` con `servidor/eclipse/index.ts` y **desactivar "Verify JWT"** (la función comprueba la sesión y la firma ella misma).
5. Supabase → Edge Functions → Secrets: `GITHUB_DESCARGAS_TOKEN` (solo lectura), `GITHUB_DESCARGAS_REPO`, `DISCORD_FEEDBACK_WEBHOOK`.
6. Publicar un build en `pruebas`, y pasarlo a `estable` antes de publicar el loader nuevo.
7. Publicar el loader 2.2.0.
