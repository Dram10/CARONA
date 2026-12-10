# Caronas Sonhar Acordado

App para organizar caronas entre voluntários e participantes da ONG Sonhar Acordado.
Funciona no navegador do celular e pode ser instalado na tela inicial, sem loja de aplicativos.

## O que o app faz

- **Caronas:** lista das próximas caronas por dia, com busca e reserva de vaga.
- **Oferecer:** o motorista publica dia, horário, saída, destino e número de vagas.
- **Pedir:** quem não achou carona manda um pedido para a coordenação.
- **Minhas:** vagas reservadas, caronas oferecidas e pedidos feitos.
- **Confirmação no dia:** na véspera e no dia, o passageiro confirma se vai mesmo ou libera a vaga.
- **WhatsApp:** botões que abrem o WhatsApp no número da pessoa com a mensagem pronta (atraso, pedir confirmação, cancelamento).
- **Coordenação:** pedidos para encaixar, confirmações pendentes, ocupação dos carros, resumo para colar no grupo e gestão de quem é da coordenação.
- **Sugestão da IA:** na aba Coordenação, o botão "Sugerir com IA" propõe quem vai em qual carona. A coordenação aprova cada encaixe (ou todos de uma vez).
- Atualiza sozinho quando alguém reserva, confirma ou avisa atraso.

## Como colocar no ar (uma vez só, cerca de 30 minutos)

Tudo abaixo usa planos gratuitos.

### 1. Criar o banco de dados (Supabase)

1. Crie uma conta em [supabase.com](https://supabase.com) e clique em **New project**. Escolha a região **South America (São Paulo)**.
2. No menu da esquerda, abra **SQL Editor**, cole todo o conteúdo do arquivo [`supabase/schema.sql`](supabase/schema.sql) e clique em **Run**.
3. Em **Authentication > Sign In / Providers > Email**, desligue **Confirm email**.
   Assim as pessoas entram logo depois de criar a conta, sem depender de e-mail de confirmação.
   (O envio de e-mails do plano gratuito é bem limitado. Se um dia quiserem confirmação por e-mail ou "esqueci minha senha", configurem um SMTP próprio em **Authentication > Emails**.)
4. Em **Project Settings > API**, copie a **Project URL** e a chave **anon public**. Elas vão no passo 2.

### 2. Publicar o site (Vercel)

1. Crie uma conta em [vercel.com](https://vercel.com) entrando com o GitHub.
2. Clique em **Add New > Project** e escolha o repositório **CARONA**.
3. Em **Environment Variables**, adicione:
   - `VITE_SUPABASE_URL` = a Project URL do Supabase
   - `VITE_SUPABASE_ANON_KEY` = a chave anon public
4. Clique em **Deploy**. Em um minuto o app estará num endereço como `carona.vercel.app`.
5. Volte ao Supabase, em **Authentication > URL Configuration**, e coloque esse endereço em **Site URL**.

### 3. Virar coordenação

1. Abra o app, crie sua conta e preencha o cadastro.
2. No Supabase, em **SQL Editor**, rode (trocando o e-mail):

   ```sql
   update public.profiles set is_coord = true, approved = true
     where id = (select id from auth.users where email = 'seu-email@exemplo.com');
   ```

3. Recarregue o app: a aba **Coordenação** aparece. A partir daí, você mesmo pode tornar outras pessoas coordenação pelo app, em "Ver pessoas cadastradas".

### Aprovação de cadastros

Qualquer pessoa com o link consegue criar uma conta, mas só vê caronas e telefones depois que a coordenação aprova.
Os cadastros novos aparecem no topo da aba **Coordenação**, em "Cadastros aguardando aprovação".
A coordenação também pode tirar o acesso de alguém em "Ver pessoas cadastradas".

### Atualizar um banco que já estava no ar

Quando o `supabase/schema.sql` mudar, cole o arquivo inteiro de novo no **SQL Editor** e clique em **Run**. Ele não apaga dados.

Na atualização de segurança de dezembro de 2026 (aprovação de cadastros), rode também, uma única vez, a linha abaixo para aprovar quem já usava o app:

```sql
update public.profiles set approved = true;
```

### Ligar a entrada pelo celular

Na tela de login, a pessoa pode digitar o e-mail **ou** o celular com DDD, e a senha.
Para entrar pelo celular, o servidor da Vercel (`api/entrar.js`) acha a conta ligada àquele número.
Ele precisa de uma chave secreta do Supabase, que fica só na Vercel e nunca vai para o celular.

1. No Supabase, abra o projeto **CARONA** (organização "Dram10's Org") e vá em **Project Settings > API Keys**. Em **Secret keys**, copie a chave que começa com `sb_secret_` (se não houver, clique em **Create new secret key**).
2. Na Vercel, no projeto **carona**, vá em **Settings > Environment Variables**, crie `CARONA_SUPABASE_SECRET_KEY` com essa chave e marque **Production** e **Preview**.
   (Não use `SUPABASE_SECRET_KEY`: essa foi criada pela integração Supabase da Vercel e é de outro projeto.)
3. Em **Deployments**, clique em **⋯ > Redeploy** no último deploy.
4. Rode o `supabase/schema.sql` de novo no **SQL Editor**: ele passa a impedir dois cadastros com o mesmo celular.

Nunca cole essa chave em mensagens, no código ou em lugar público: com ela dá para ler e mudar o banco inteiro.
Enquanto a chave não estiver na Vercel, entrar pelo e-mail continua funcionando normalmente.
Criar conta também pode ser só com o celular (`api/cadastrar.js`). Nesse caso o servidor cria a conta com um e-mail interno, como `11987654321@celular.sonharacordado.invalid`, que nunca recebe mensagens.
Se alguém que criou a conta pelo celular esquecer a senha, a coordenação troca a senha em **Supabase > Authentication > Users**.

### Ligar a sugestão da IA (opcional)

A IA roda numa função do servidor da Vercel (`api/sugerir.js`), pelo **Vercel AI Gateway**. A chave nunca vai para o celular.

1. Na Vercel, abra **AI Gateway > API Keys > Create key** e copie a chave.
2. No projeto **carona**, vá em **Settings > Environment Variables**, crie `AI_GATEWAY_API_KEY` com a chave e marque **Production** e **Preview**.
3. Em **Deployments**, clique em **⋯ > Redeploy** no último deploy para a chave valer.

Na Vercel a chave não é obrigatória: a função entra no AI Gateway pelo OIDC do projeto (Settings > Security). A chave só é necessária para rodar fora da Vercel.

Só a coordenação consegue usar. A IA recebe apenas dias, horários, lugares e observações dos pedidos, sem nomes nem telefones, e não muda nada no banco sozinha.
O modelo padrão é `anthropic/claude-sonnet-5.5`; para trocar, crie a variável `AI_MODEL` com outro modelo do AI Gateway.

### 4. Instalar no celular

Abra o endereço do app no celular.
- **Android (Chrome):** menu ⋮ > **Adicionar à tela inicial**.
- **iPhone (Safari):** botão Compartilhar > **Adicionar à Tela de Início**.

## Privacidade (LGPD)

No primeiro acesso, cada pessoa autoriza o uso de nome, celular e bairro para organizar as caronas.
O nome aparece para membros aprovados pela coordenação. Celular e bairro só aparecem para a coordenação e para quem está na mesma carona (motorista e passageiros), para combinarem pelo WhatsApp. Os pedidos de carona só são vistos pela própria pessoa e pela coordenação.
Cada pessoa pode apagar a própria conta em **Meu perfil > Apagar minha conta**; isso remove login, cadastro, caronas, reservas e pedidos.
A coordenação também pode remover alguém em **Supabase > Authentication > Users**.

## Para quem for mexer no código

Feito com [React](https://react.dev) + [Vite](https://vite.dev) e [Supabase](https://supabase.com) (banco Postgres, login e atualização ao vivo).

```bash
npm install
cp .env.example .env.local   # preencha com os dados do Supabase
npm run dev                  # abre em http://localhost:5173
npm run build                # gera a versão de produção em dist/
```

Organização:

- `supabase/schema.sql`: tabelas, regras de acesso (quem pode ver e mudar o quê) e validações, como não reservar carona lotada.
- `src/App.jsx`: login, carregamento dos dados e abas.
- `src/pages/`: uma tela por aba.
- `src/components/RideCard.jsx`: o cartão de carona, com reserva, confirmação e botões de WhatsApp.
- `src/lib.js`: datas, telefones e links do WhatsApp.

### Próximos passos possíveis

- Lembretes automáticos pelo WhatsApp (exige a API oficial do WhatsApp Business, que é paga por conversa).
- Caronas de volta e caronas que se repetem toda semana.
- Login com Google.
- Entrar com código por SMS ou WhatsApp, sem senha (exige um serviço pago de envio, como Twilio).
