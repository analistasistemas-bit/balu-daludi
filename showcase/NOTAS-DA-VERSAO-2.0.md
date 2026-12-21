# Balu - Daludi 2.0: o que mudou

A versão 2.0 traz uma janela grande para ver tudo o que o Balu faz, um histórico das suas conversas e a ligação com seus apps (Gmail, Agenda, Drive e outros). O painel pequeno de sempre continua igual.

## Novidades

- **Janela grande.** No painel, clique em "Expandir". Para voltar ao painel pequeno, clique em "Recolher". Se você fechar a janela grande, o Balu continua aberto e ouvindo. A janela lembra o tamanho e a posição.
- **Conversa.** Mostra o que você disse ou digitou e o que o Balu respondeu, em ordem. Cada ação vira um cartão que diz se deu certo ou não. Você pode escrever no campo de texto (Enter envia) ou usar o microfone.
- **Ao vivo.** Mostra se o Balu está ouvindo, pausado ou controlando o Mac. Antes de uma ação arriscada, aparece um cartão com o texto ou o alvo exato e os botões "Aprovar" e "Não". Também tem um registro das ações da sessão e o botão "Parar tudo", que cancela a ação, recusa as que estavam na fila e pausa a escuta.
- **Histórico.** Suas conversas, da mais nova para a mais antiga, com busca por palavra. Dá para abrir uma conversa e continuar de onde parou, ou apagar (o Balu pede confirmação). Você escolhe guardar por 30 dias, 90 dias ou sempre. O padrão é 90 dias.
- **Conexões.** Ligue o Balu aos seus apps usando a sua própria chave do Composio. A lista começa com Gmail, Google Agenda, Google Drive, Google Docs, Google Sheets, YouTube e GitHub, e outros apps ficam em "Mais apps". Cada app tem liga e desliga: desligado, o Balu não vê nem usa. "Atualizar" só busca o estado quando você clica.
- **Assistente.** Escolha a voz (com o botão "Ouvir" para testar), escreva a personalidade do Balu em até 2.000 caracteres, ligue ou desligue a saudação ao abrir e troque o idioma. "Salvar" aplica e "Descartar" desfaz. Não precisa reiniciar.
- **Início.** Quantas conversas, mensagens e ações aprovadas você teve, e um gráfico dos últimos 14 dias separando voz e texto. "Zerar estatísticas" pede confirmação e não apaga suas conversas.

## Privacidade e segurança

- **Só um clique aprova.** Uma ação que pede cartão só roda se você clicar em "Aprovar" com o mouse. Esc, "Não", dizer ou digitar "sim", "Parar tudo" ou não responder em 2 minutos contam como "não".
- **Mudanças nos seus apps sempre pedem cartão.** Enviar e-mail, criar evento, apagar arquivo e qualquer coisa que o Balu não saiba dizer se é só leitura. Isso não pode ser desligado.
- **Os dados dos seus apps não vão para o Gemini.** Pedidos que envolvem seus apps são feitos pelo Claude. O conteúdo aparece na tela e a voz diz só "Pronto, está na tela."
- **A chave do Composio fica só no Chaveiro do Mac.** Ela aparece mascarada e sai com um clique em remover.
- **Tudo fica no seu Mac.** Histórico, números do Início e configurações ficam numa pasta do app no seu Mac. Não existe conta, cadastro nem servidor do Balu. Seus pedidos vão apenas para os serviços que você usa: Claude, Gemini e, se você ligar, o Composio.
- **Atenção à opção "Pular pedidos de permissão" (em Geral).** Se você ligar, as ações no Mac rodam sem cartão. Nos seus apps, mudanças continuam pedindo cartão.

## O que você precisa

- Nada de novo para continuar usando o Balu como antes.
- Para ligar seus apps: uma conta própria no Composio (opcional) e a chave dela, colada em Conexões. Preços e limites são os do Composio.
- O conteúdo dos apps é lido pelo Claude, então o Claude precisa estar conectado.
- Para testar vozes com "Ouvir", uma chave do Gemini.

## Limites conhecidos

- No macOS 13, quando o Balu olha a tela, as janelas dele podem aparecer na captura. Se a janela grande estiver mostrando um e-mail, esse conteúdo pode ir junto. No macOS 14 ou mais novo, o Balu fica fora da captura.
- Os estados das conexões ("Atualizar" e "Reconectar") ainda não foram conferidos com todas as respostas reais do Composio.
- No cartão, o nome da ação de um app às vezes aparece em inglês (por exemplo, "Send email").
- Uma busca de ferramentas pode citar um app que você desligou, mas o Balu não consegue usá-lo.
- O registro da sessão no Ao vivo mostra as recusas das tarefas de fundo, não os passos aprovados.

## Créditos e licença

Balu - Daludi é baseado no Jarvis v0.2.12 de EricTechPro (AGPL-3.0). Código-fonte: analistasistemas-bit/balu-daludi. Licença: AGPL-3.0. Se você distribuir uma versão modificada, compartilhe o código-fonte.
