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
- A partida online depende de `wss://sinuca2d-online.onrender.com`, mas o código-fonte do servidor e seu protocolo não estão presentes no material auditado. O cliente atual sincroniza posições das bolas, mas não envia todo o estado da partida (vez, grupos, faltas e vencedor). Não declarar multiplayer completo até corrigir e testar isso com dois aparelhos.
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
