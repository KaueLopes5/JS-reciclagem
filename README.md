# JS Reciclagem

Sistema para cuidar da empresa de reciclagem: o que entrou, o que saiu, quem deve, quem precisa receber e o que não pode esquecer.

Roda no próprio computador, sem mensalidade. Os dados da empresa ficam nele e não vêm para este site: aqui fica só o programa. Nada vai para a internet, a não ser que você ligue a voz e a foto (veja abaixo).

![Painel](docs/painel.jpg)

As imagens são de uma empresa inventada.

## Instalar

Precisa de Windows 10 ou 11 de 64 bits e de internet na hora de instalar.

1. **[Baixe o ZIP](https://github.com/KaueLopes5/js-reciclagem/archive/refs/heads/main.zip)**.
2. Na pasta Downloads, clique com o botão direito no arquivo e escolha **Extrair tudo**.
3. Abra a pasta que apareceu e dê dois cliques em **INSTALAR** (ou INSTALAR.bat).
4. Se o Windows mostrar uma tela azul dizendo que protegeu o computador, clique em **Mais informações** e depois em **Executar assim mesmo**. Ela aparece porque o programa é novo e não tem certificado pago. Só faça isso se baixou por este link.
5. No fim ele pergunta se quer instalar o assistente com inteligência artificial. Responda **S** ou **N**. Dá para instalar depois.

Pronto: aparece o ícone **JS Reciclagem** na área de trabalho. Na primeira vez, crie a senha e diga quanto tem em caixa.

Não precisa ser administrador, nem instalar mais nada antes.

## O que ele faz

- **Painel**: dinheiro em caixa, o que entrou e saiu no mês e a lista do que precisa de você, começando pelo que está atrasado.
- **Contar o que aconteceu**: escreva "paguei 150 de luz" ou "comprei 30 kg de papelão do Zé". Ele entende, mostra o que vai gravar e só grava quando você confirma.
- **Compra e venda**: pesa, calcula, usa o preço combinado de cada cliente e gera recibo.
- **Dinheiro**: entradas, saídas, contas para pagar e receber, e contas que se repetem todo mês.
- **Funcionários**: vales, dias trabalhados, extras, descontos e pagamento com recibo. O vale já sai descontado.
- **Materiais**: quanto paga, por quanto vende, quanto tem no pátio e quanto ganha em cada um.
- **Clientes**: telefone, histórico, quanto deve e o preço combinado. Abre o WhatsApp com a cobrança escrita.
- **Agenda e caderno**: lembretes que se repetem e um lugar para anotar o resto.
- **Relatórios**: para onde foi o dinheiro, por mês, material, cliente e funcionário. Imprime e baixa para o Excel.
- **Assistente**: responde perguntas como "quem me deve?" e "quanto gastei com gasolina?".

![Registrar escrevendo](docs/registrar.jpg)

| Funcionário | No celular |
|---|---|
| ![Funcionário](docs/funcionario.jpg) | ![Celular](docs/celular.jpg) |

## Já usa a planilha?

Em **Configurações > Trazer da planilha**, escolha o arquivo `JS_Reciclagem_Controle.xlsx`. O sistema mostra o que achou antes de gravar.

## Cópia de segurança

O sistema guarda uma cópia por dia em `Documentos\JS Reciclagem - Cópias` e mantém as últimas 30.

Essas cópias ficam no mesmo computador. **De vez em quando, vá em Configurações > Cópia de segurança, baixe uma e guarde em um pendrive.** Se o computador quebrar, é ela que salva tudo.

Para mudar de computador: instale no novo e, em Cópia de segurança, escolha **Voltar uma cópia de arquivo**.

## Usar no celular

Em **Configurações > Usar no celular**, ligue a opção e abra no celular o endereço que aparecer. O celular precisa estar no mesmo Wi-Fi, e o computador ligado. Se o Windows perguntar, permita o acesso em **redes privadas**. Não ligue isso em Wi-Fi público.

## Assistente com inteligência artificial

Usa o [Ollama](https://ollama.com), gratuito, que roda dentro do computador. Pede uns 4 GB de download e pelo menos 8 GB de memória.

Os valores vêm sempre direto do sistema. Na conversa livre, a inteligência artificial pode errar, então não use a resposta dela como certeza. Sem o Ollama, todo o resto funciona igual, inclusive registrar escrevendo.

## Voz e foto de tabela de preços (opcional)

Para falar com o sistema e mandar foto de tabela de preços, ele usa o [Groq](https://console.groq.com/keys), um serviço da internet com uso grátis até um limite por dia. Vem desligado, e os botões de microfone e foto só aparecem depois de ligar. Para isso, crie uma chave no site e cole em **Configurações > Assistente**.

Com ele ligado, vão para o Groq: o áudio do microfone, as fotos e as frases e perguntas mais difíceis, junto com os nomes de clientes, materiais e funcionários e os números que a resposta precisar. A chave fica só neste computador, fora das cópias de segurança. Tudo que ele entende aparece na tela para confirmar antes de guardar.

## Atualizar, senha e desinstalar

No menu Iniciar, na pasta **JS Reciclagem**:

- **Atualizar**: baixa a versão mais nova. Os dados não mudam.
- **Trocar senha**: para quem esqueceu.
- **Desinstalar**: tira o programa e deixa os dados guardados.

## Se não abrir

- Dê dois cliques no ícone de novo e espere uns 20 segundos.
- Reinicie o computador e tente outra vez.
- Se continuar, rode o INSTALAR de novo: ele arruma o programa e não mexe nos dados.
- O motivo do erro fica em `%LOCALAPPDATA%\JS Reciclagem\dados\erros.log`.

---

## Para quem for mexer no código

Node.js 24, sem nenhuma dependência: servidor com `node:http`, banco com `node:sqlite` e interface em JavaScript puro, sem etapa de build.

```
npm start         # abre em http://localhost:4780
npm run exemplo   # empresa inventada em http://localhost:4781, senha "exemplo"
npm test
```

| Pasta | O que tem |
|---|---|
| `servidor/` | regras, banco, segurança e assistente |
| `publico/` | telas |
| `instalador/` | instalar, abrir, atualizar e desinstalar no Windows |
| `ferramentas/` | empresa de exemplo e troca de senha |
| `testes/` | testes automáticos |

Os dados ficam em `%LOCALAPPDATA%\JS Reciclagem\dados` e nunca entram no repositório. Valores são guardados em centavos inteiros.
