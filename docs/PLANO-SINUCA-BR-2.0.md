# Sinuca BR 2.0 — Arena Edition

## Direção da atualização
A versão 2.0 passa a ser uma reformulação ampla da experiência do Sinuca BR, com identidade visual própria de salão/arena premium. A geometria da mesa de jogo permanece inalterada: mesmas dimensões, proporção, posição e quantidade de caçapas.

## Entregas visuais já aplicadas no branch
- Nova identidade visual escura em verde-esmeralda, madeira e dourado suave.
- Nova arte vetorial original de abertura e destaque do menu, com mesa, bolas e iluminação de salão.
- Redesenho responsivo da tela de entrada, cabeçalho, cartões de navegação, painéis, login e HUD.
- Organização dos cartões de menu em grade adaptável para celular, tablet e paisagem, com rolagem vertical quando necessário.
- Melhor contraste, hierarquia tipográfica, estados de toque, bordas e profundidade dos componentes.
- Controle de som no menu, com preferência salva no aparelho.
- Efeitos sonoros sintetizados para interface, tacada, colisão entre bolas, rebote nas tabelas e encaçapamento.
- Melhorias de acabamento da mesa, bolas e taco preservadas, sem alterar a área de jogo.

## Próximas frentes da atualização completa
1. Revisar a experiência de partida: placar, vez do jogador, força, mira, efeitos e retorno visual de faltas/vitórias.
2. Testar e corrigir navegação de todos os botões, loja, perfil, treino e telas de configuração.
3. Revisar a renderização da mesa e o defeito relatado na lateral esquerda em diferentes proporções de tela.
4. Ajustar o comportamento do taco e dos gestos de toque em aparelhos Android.
5. Refinar animações, transições, efeitos de colisão e áudio após teste em aparelho.
6. Validar autenticação Firebase, persistência e recursos online. Não anunciar matchmaking, ranking ou torneios como ativos sem teste real entre dispositivos.
7. Manter loja como demonstração até integrar Google Play Billing e validação segura no servidor.

## Compatibilidade e lançamento
- Manter o applicationId atual e a identidade do aplicativo.
- Não trocar a chave de assinatura usada nas builds existentes.
- A versão de desenvolvimento está marcada como 2.0 / versionCode 26; não publicar ou recomendar instalação por cima da versão anterior sem conferir assinatura e pacote do APK instalado.
- Não pedir desinstalação antecipada.
- Build gerado não significa teste em aparelho. Registrar separadamente compilação, artefato e validação real.

## Regras de conteúdo
- Criar arte, código, sons e interface próprios.
- Não copiar código, marca, imagens, sons, modelos 3D, animações ou outros ativos proprietários de jogos de terceiros.
