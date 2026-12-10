/**
 * Configuração do Supabase (Settings → API Keys no painel do Supabase).
 *
 * - `url`: o "Project URL", no formato https://xxxx.supabase.co
 * - `chavePublica`: a chave "publishable" (ou a antiga "anon public").
 *
 * Essa chave é pública por definição: ela só dá o acesso que as regras de
 * segurança do banco (RLS, em supabase/schema.sql) permitem. NUNCA coloque aqui
 * a chave "secret" / "service_role", que ignora essas regras.
 *
 * Com os campos vazios, o site usa o arquivo local dados/produtos.json
 * e o painel do administrador fica desativado.
 */
export const SUPABASE = Object.freeze({
  url: '',
  chavePublica: '',
});
