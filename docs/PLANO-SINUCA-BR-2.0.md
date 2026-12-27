# Sinuca BR 2.0 — plano de entrega

## Objetivo
Preparar uma atualização ampla do mesmo aplicativo, preservando o identificador do pacote e a configuração de assinatura já utilizada. A mesa mantém exatamente as dimensões, proporção e layout atuais.

## Escopo da versão 2.0
- Corrigir navegação, botões, loja, perfil e fluxo de entrada nas partidas.
- Revisar renderização da mesa, especialmente o defeito relatado no lado esquerdo, sem deslocar bordas ou caçapas.
- Corrigir alinhamento, posição, escala e controle do taco.
- Melhorar física, mira, potência, efeitos, colisões e animações.
- Consolidar perfil local e progressão; conectar autenticação e persistência Firebase somente após validar configuração e regras.
- Melhorar loja de demonstração, inventário, personalização e melhorias dos tacos.
- Preparar fluxo de amigos/salas online; só anunciar matchmaking, ranking e torneios como ativos quando servidor e persistência estiverem implementados e testados.
- Preparar missões, recompensas e estatísticas com validação no servidor quando aplicável.
- Melhorar interface para telas Android e acessibilidade de toque.

## Regras de segurança e lançamento
- Não copiar código, marca, imagens, sons, modelos 3D, animações ou outros ativos proprietários do 8 Ball Pool.
- Usar referências apenas para entender categorias de funcionalidades e criar implementação e identidade visual próprias.
- Não habilitar compras reais até integrar Google Play Billing e validação segura no servidor.
- Não alterar applicationId, package name ou assinatura estável.
- Incrementar versionCode e versionName somente na build de lançamento 2.0, após as correções e testes.
- Não declarar recursos online como concluídos sem testes reais entre dispositivos.

## Etapas de validação
1. Reproduzir e corrigir o bug visual/funcional do lado esquerdo da mesa.
2. Corrigir e testar o taco e os controles de toque.
3. Testar todos os botões e telas no Android.
4. Validar Firebase e servidor online, identificando claramente o que está ativo e o que permanece em preparação.
5. Compilar APK, verificar pacote/assinatura e entregar para teste sem pedir desinstalação antecipada da versão instalada.
