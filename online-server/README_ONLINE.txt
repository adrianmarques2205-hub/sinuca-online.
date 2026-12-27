# Sinuca BR — servidor online

Servidor Node.js + WebSocket com autenticação Firebase ID Token e Firestore.

## Configuração obrigatória no Render
1. Publique a Blueprint deste repositório.
2. No Firebase Console, abra o projeto `sinuca-br-82f3d` → Configurações do projeto → Contas de serviço → Gerar nova chave privada. Baixe o JSON com segurança.
3. No serviço `sinuca2d-online` do Render, abra Environment e crie a variável secreta `FIREBASE_SERVICE_ACCOUNT_JSON`, colando o conteúdo completo desse JSON. Não coloque esse JSON no GitHub, em mensagens ou no APK.
4. A conta de serviço precisa de acesso ao Firebase Authentication (verificação de ID tokens) e ao Firestore.
5. Faça deploy e confirme `/health` retornando `ok:true`.
6. O cliente Android precisa estar com login Firebase ativo para conectar por WebSocket.
7. Publique as regras do Firestore na raiz do repositório com Firebase CLI: `firebase deploy --only firestore:rules --project sinuca-br-82f3d` (é necessário autenticar a CLI com uma conta que tenha acesso ao projeto).

## API
Todas as rotas `/api/*` exigem `Authorization: Bearer <Firebase ID token>`.
- `GET/PATCH /api/me`: perfil e tag pública.
- `GET /api/friends`, `POST /api/friends/request`, `POST /api/friends/requests/:id/accept`.
- `GET/POST /api/clubs`, `POST /api/clubs/join`, `GET/POST /api/clubs/:id/messages`.
- `GET/POST /api/tournaments`, `POST /api/tournaments/:id/join`.
- `GET /api/leaderboard`, `GET /api/season`, `POST /api/progression`.

## WebSocket
Conexão autenticada em `wss://<host>/?token=<Firebase ID token>`.
Eventos: `quick_match`, `create`, `join`, `start`, `shot`, `state`, `leave`, `result`.
O servidor controla salas, participantes e alternância de turno. A simulação física ainda é executada pelo anfitrião; não é anti-cheat autoritativo. Para competição com prêmios, será necessário mover também a simulação/validação de regras para o servidor.

## Importante
A memória de salas e fila é mantida em processo; um serviço free com uma instância suporta o MVP, mas não alta disponibilidade. A progressão só deve ser enviada pelo cliente depois de resultado verificado. Pagamentos não fazem parte deste serviço.
