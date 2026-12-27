# Sinuca BR 2.0 — auditoria e validação

## Ajustes aplicados nesta rodada
- A mira agora calcula a primeira colisão provável com outra bola e mostra o ponto de contato e a direção inicial da bola atingida; a linha respeita a primeira borracha quando não há bola no caminho.
- A física foi aprimorada com curva por efeito lateral, perda gradual de giro, resposta tangencial nas borrachas e transferência de efeito nas colisões entre bolas.
- O cancelamento/interrupção do gesto na barra de força agora cancela a tacada e limpa o indicador, em vez de dispará-la acidentalmente.
- O gesto do controle de efeito acompanha o ponteiro capturado e encerra corretamente em `pointerup`, `pointercancel` e perda de captura, inclusive em telas sensíveis ao toque.
- A recompensa diária usa a data local do aparelho, evitando mudança de dia inesperada por conversão UTC.
- O WebView Android bloqueia navegação para URLs externas, conteúdo misto e acesso do JavaScript local a arquivos/URLs externas; também encerra a instância ao destruir a Activity.

## O que o repositório confirma
- O identificador Android configurado é `com.sinucabr.game.v2`; o arquivo `app/google-services.json` declara o mesmo package name.
- O projeto contém ponte nativa para Firebase Authentication (cadastro, login, recuperação e restauração de sessão) e gravação de perfil no Firestore.
- A loja e as moedas atuais são de demonstração e ficam no armazenamento local do aparelho.
- A mesa usa coordenadas fixas no canvas (1280×720). A mira preditiva e a física foram atualizadas nesta rodada, mas ainda precisam de calibração e teste em aparelho real.

## Bloqueios que impedem declarar a 2.0 pronta
- A partida online depende de `wss://sinuca2d-online.onrender.com`. O protocolo agora envia comandos de tacada ao servidor e recebe estados finais calculados pelo servidor; ainda falta teste integrado com dois aparelhos e validação visual da transição entre tacadas.
- Não foi localizado arquivo de regras do Firestore nesta auditoria. Antes de persistir dados de perfil/progresso, configurar regras que limitem leitura e escrita ao UID autenticado.
- O Gradle usa a configuração de assinatura `debug` baseada em `~/.android/debug.keystore`. A identidade da chave precisa ser comparada com a do APK instalado; não desinstalar o app antigo nem prometer atualização por cima sem essa comparação.
- A loja não pode cobrar dinheiro real sem Google Play Billing e validação segura no servidor.
- Build e teste em aparelho são etapas distintas. Não marcar como validado até obter resultado de CI e teste manual Android.

## Roteiro obrigatório antes da distribuição
1. Compilar em CI e corrigir todos os erros.
2. Testar menu, perfil, loja, configurações e retorno da partida em Android real.
3. Testar a nova previsão de contato, trajetória, barra de força, cancelamento do toque, efeito lateral/longitudinal, colisões, borrachas, caçapas e reposicionamento da bola branca.
4. Reproduzir o problema da borda esquerda em diferentes proporções e orientações, sem alterar a geometria da mesa.
5. Validar regras do Firestore e autenticação em conta de teste.
6. Corrigir protocolo online com servidor presente e testar uma partida completa entre dois aparelhos.
7. Comparar SHA-256 do certificado do APK novo e do APK instalado antes de orientar atualização.

## Infraestrutura online — implementação de MVP
- Servidor Node.js 24 em `online-server/server.js`, com Firebase Admin v14 via imports modulares, verificação de ID tokens, REST autenticada e WebSocket autenticado.
- Salas privadas e fila rápida, limite de dois jogadores, controle de turnos, sincronização do estado da mesa e reposicionamento da bola branca.
- Perfil remoto com tag pública; amigos e pedidos; clubes com mensagens persistidas; torneios eliminatórios com confirmação dupla de resultados; ranking XP; temporada; inventário e moedas remotos; compras cosméticas e melhorias de tacos; recompensa diária.
- O servidor agora rejeita snapshots de mesa com coordenadas/velocidades não finitas, bolas duplicadas, identificadores fora da faixa ou ausência da bola branca; limita a frequência de snapshots e exige estado final declarado como vencedor e bolas paradas antes de aceitar um resultado.
- Antes de aceitar uma tacada, o servidor exige snapshot anterior validado, bolas paradas, bola branca presente e direção de mira válida. Entre snapshots consecutivos, rejeita deslocamentos incompatíveis com a velocidade observada (teleporte), com tolerância para latência e bolas retiradas da mesa.
- A ponte Android agora entrega Firebase ID Token ao JavaScript sem inserir chave administrativa no aplicativo.
- `firestore.rules`, `firebase.json` e `.firebaserc` preparados. O cliente não pode alterar diretamente XP, moedas, inventário ou dados sociais/competitivos.
- CI do servidor verifica sintaxe de `server.js`, imports modulares do Firebase Admin e JavaScript do WebView. A auditoria npm após atualizar Firebase Admin v14 reportou 0 vulnerabilidades; scripts de instalação permitidos ficam fixados por versão.

## Bloqueios externos e limites de produção
- O serviço Render `sinuca2d-online` existe, mas está configurado para a branch `main`; a branch de desenvolvimento é `work/sinuca-br-2.0-polish`.
- O serviço não lista variáveis de ambiente próprias. Antes do deploy desta versão, configurar `FIREBASE_SERVICE_ACCOUNT_JSON` com chave privada do projeto Firebase `sinuca-br-82f3d`, atualizar a branch de deploy e publicar as regras Firestore com Firebase CLI.
- O servidor agora monta a formação inicial canônica de 8 ou 9 bolas, recebe a mira/força/efeitos, executa a simulação determinística em passos fixos de 1/120 s, calcula colisões, borrachas, desaceleração, efeitos, caçapas e bola na mão, e resolve primeiro contato, grupos, faltas, troca de turno e vitória nas regras básicas de 8/9 bolas. Depois da inicialização, snapshots enviados pelo anfitrião são ignorados; o cliente desativa sua própria física durante partidas online e aplica o estado calculado pelo servidor. O motor é uma transposição dos coeficientes atuais do jogo e ainda exige calibração em aparelho real.
- Torneios já abrem salas autenticadas automaticamente para cada confronto e exigem confirmação dos dois jogadores do resultado registrado.
- Mensagens de clubes ficam persistidas e são entregues em tempo real via WebSocket enquanto os membros estão conectados; push offline não existe.
- Missões de tacadas continuam locais. Recompensa diária, inventário e moedas cosméticas são remotos.
- Google Play Billing e validação de pagamentos reais ainda não implementados.
- O serviço Render não foi atualizado nem implantado nesta rodada por falta da credencial administrativa Firebase. Não declarar recursos online ativos até configurar e testar o deploy.

## Política de compilação
- O workflow de APK foi alterado para `workflow_dispatch` somente, evitando builds automáticos durante novas alterações.
- Não gerar APK até autorização explícita e conclusão da integração/testes online.


## Física autoritativa — etapa inicial em desenvolvimento
- Criado `online-server/physics.js`, um núcleo determinístico de simulação 2D no servidor, com passo fixo de 1/120 s e parâmetros inicialmente alinhados à física atual do canvas Android (mesa 1280×720, raio das bolas, seis caçapas, atrito do pano, restituição das borrachas e colisões entre bolas).
- O módulo já calcula desaceleração, efeito lateral/longitudinal, colisões, rebotes, encaçapamentos, primeira bola tocada e bola branca na mão; também oferece simulação completa de uma tacada com limite de passos e validação do estado de entrada.
- Criada suíte automatizada `online-server/tests/physics.test.js` para validar estado, atrito, colisão, borracha, caçapa, falta da branca e determinismo. O comando `npm run check` agora inclui esses testes.
- **Limite desta etapa:** o núcleo ainda não foi conectado ao protocolo WebSocket nem substituiu a simulação do anfitrião. Partidas online continuam usando a física do cliente; não anunciar física autoritativa ativa até concluir integração, replicação de estado, validação das regras e testes de duas contas/dispositivos.


## Física autoritativa — etapa de integração
- `online-server/physics.js` contém a simulação determinística em passos fixos, alinhada aos coeficientes do cliente (restituição, atrito do pano, efeito e geometria da mesa).
- `online-server/rules.js` calcula as regras de 8 e 9 bolas no servidor, incluindo primeiro contato, grupos, faltas, bola na mão, vitória e reposição da bola 9 quando encaçapada em falta.
- O servidor cria a formação inicial no próprio backend; o anfitrião não define a disposição inicial das bolas.
- O cliente envia somente a intenção da tacada (mira, força e efeitos) e recebe `authoritative_state`. A física local fica desligada enquanto o jogador está em uma sala online.
- Testes automatizados cobrem movimento/desaceleração, colisões, borrachas, caçapas, bola branca, validação da formação e regras de 8/9 bolas.
- Limitações restantes: sincronização visual/interpolação entre tacadas, calibração física com dois aparelhos, auditoria de todas as variantes de regras e teste de reconexão/latência. Não declarar o multiplayer pronto para produção até concluir esses testes.


## Sincronização visual online — etapa de reprodução
- O motor de física agora pode capturar quadros determinísticos da tacada, com amostragem limitada a 360 quadros para controlar memória e tráfego.
- O servidor transmite o estado final e os quadros de reprodução em pacotes de até oito quadros, respeitando o limite WebSocket de 32 KiB.
- O cliente aguarda os pacotes, reproduz a sequência em tempo real e aplica o estado final autoritativo após a animação. Durante a reprodução, a entrada do jogador permanece bloqueada e a física local continua desativada.
- Teste automatizado adicional confirma que os quadros capturados são determinísticos e terminam no mesmo estado final da simulação.
- CI GitHub Actions #110 passou: sintaxe do servidor, testes, auditoria de dependências e sintaxe do JavaScript do Android WebView.
- Ainda não houve teste real entre dois aparelhos nem compilação/instalação do APK desta etapa. O backend atualizado também precisa ser publicado no Render antes do teste online real.
