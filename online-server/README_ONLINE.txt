# Sinuca BR — servidor online

Servidor Node.js 24 + WebSocket + Firebase Admin/Firestore. O código do servidor está em `online-server/server.js`.

## Configuração do serviço Render já existente
O serviço Render `sinuca2d-online` já existe e usa a pasta `online-server`. Depois que o PR de desenvolvimento for integrado à branch de lançamento:
1. No Render, abra o serviço `sinuca2d-online` e altere a branch de deploy para `release/sinuca-br-2.0` (ou a branch que receber a integração).
2. Confirme Root Directory `online-server`, Build Command `npm install --strict-allow-scripts`, Start Command `npm start` e Health Check Path `/health`.
3. No Firebase Console, abra o projeto `sinuca-br-82f3d` → Configurações do projeto → Contas de serviço → Gerar nova chave privada.
4. No Render → Environment, crie o segredo `FIREBASE_SERVICE_ACCOUNT_JSON` e cole o JSON completo da chave privada. Não envie esse arquivo por chat nem o coloque no GitHub ou no APK.
5. Faça deploy e confirme `/health` retornando `ok:true`.
6. Publique as regras de Firestore a partir da raiz do repositório: `firebase deploy --only firestore:rules --project sinuca-br-82f3d`. É necessário autenticar a Firebase CLI com uma conta que tenha acesso ao projeto.

**O servidor falha ao iniciar sem `FIREBASE_SERVICE_ACCOUNT_JSON` ou Application Default Credentials.** Essa chave ainda precisa ser adicionada ao Render; ela não está no repositório.

## API autenticada
Todas as rotas `/api/*` exigem `Authorization: Bearer <Firebase ID token>`.
- `GET/PATCH /api/me`: perfil, tag pública e estatísticas.
- `GET /api/friends`, `POST /api/friends/request`, `POST /api/friends/requests/:id/accept`.
- `GET/POST /api/clubs`, `POST /api/clubs/join`, `GET/POST /api/clubs/:id/messages`.
- `GET/POST /api/tournaments`, `POST /api/tournaments/:id/join`, `POST /api/tournaments/:id/start`, `POST /api/tournaments/:id/matches/:matchId/report`.
- `GET /api/leaderboard`, `GET /api/season`.
- `GET /api/store`, `POST /api/store/purchase`, `POST /api/store/equip`, `POST /api/store/upgrade`.
- `GET/POST /api/rewards/daily`.

O servidor mantém moedas, inventário e recompensas diárias em Firestore. XP de partida é concedido após o anfitrião encerrar a partida; o campeão do torneio recebe bônus após os dois participantes confirmarem o resultado.

## WebSocket autenticado
Conexão em `wss://<host>/?token=<Firebase ID token>`. Eventos: `quick_match`, `create`, `join`, `start`, `shot`, `state`, `place_ball`, `turn_update`, `leave`, `result`.
O servidor autentica usuários, gerencia salas, participantes, fila e alternância de turnos. **A física ainda é simulada no aparelho do anfitrião**; portanto este é um MVP online, não um sistema anti-trapaça autoritativo. Resultados de partidas e torneios ainda precisam de simulação e validação completas no servidor antes de ranking competitivo com prêmios.

## Limitações
- Salas e fila ficam em memória; uma instância suporta o MVP, sem alta disponibilidade.
- O chat de clube é persistido, mas não usa entrega em tempo real/push.
- Torneios abrem automaticamente uma sala autenticada para os dois participantes; o resultado da sala é registrado e precisa de confirmação dos dois jogadores.
- Missões de tacadas permanecem locais; a recompensa diária é validada no servidor.
- Google Play Billing e validação de compras em dinheiro real não estão implementados.
