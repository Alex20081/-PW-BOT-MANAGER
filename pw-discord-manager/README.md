# 🎮 Perfect World - Gerenciador do Discord (Bot & Painel)

Este é um sistema completo de Bot para Discord com Painel de Controle (Dashboard Web) desenvolvido para facilitar o gerenciamento de servidores de Perfect World no Discord.

## 💾 1. Como Exportar o Projeto para o GitHub (do Google AI Studio)

Se você está criando este projeto no **Google AI Studio / Code Agent**:
1. No canto superior direito, clique no menu de **Configurações/Ações** (ícone de engrenagem ou reticências).
2. Selecione **Export to GitHub** (Exportar para o GitHub).
3. Conecte sua conta do GitHub e escolha um nome para o repositório.
4. O código será enviado automaticamente como um repositório privado ou público. 

*Alternativa:* Você pode clicar em **Download as ZIP**, extrair os arquivos no seu computador e enviar para o GitHub manualmente via GitHub Desktop ou linha de comando.

---

## 🛠️ 2. Como Hospedar em uma VPS (Linux/Ubuntu) usando Docker (Recomendado)

A melhor forma de hospedar seu bot para que ele não perca dados (Logs, Mórmulas Fixas, Configurações de Welcome) ao ser reiniciado é utilizando o **Docker Compose**.

### Pré-requisitos na VPS:
1. Instale o Docker e o Docker Compose.
2. Tenha o Git instalado para clonar o projeto.

### Passo-a-Passo:

**1. Clone o seu repositório do GitHub na VPS:**
```bash
git clone https://github.com/SEU_USUARIO/SEU_REPOSITORIO.git
cd SEU_REPOSITORIO
```

**2. Crie os arquivos de ambiente e banco de dados vazios para mapear no Docker:**
Como o bot salva as configs num arquivo `database.json` e as imagens enviadas localmente na pasta `uploads/`, precisamos criar esses espaços para que eles fiquem salvos (persistência de dados) mesmo se o bot reiniciar.

```bash
mkdir uploads
echo "{}" > database.json
chmod 777 uploads
chmod 666 database.json
```

**3. Inicie o sistema com Docker Compose:**
Na pasta principal do projeto do bot, apenas rode:
```bash
docker-compose up -d --build
```
Isso vai instalar, compilar e deixar o bot rodando silenciosamente no fundo.

* **Seu painel estará disponível em:** `http://IP_DA_SUA_VPS:3000`

---

## 💻 3. Como Rodar Localmente (no seu PC ou painel Pterodactyl) sem Docker

Se quiser hospedar em sites como a SquareCloud, Discloud, Pterodactyl ou na sua máquina via terminal:

1. Certifique-se de ter **Node.js (versão 18+)** instalado.
2. Abra o terminal na pasta do bot.
3. Instale os pacotes e realize a compilação (Build):
```bash
npm install
npm run build
```
4. Inicie o projeto:
```bash
npm run start
```
*(Ou se não funcionar: `npx tsx server.ts`)*

O dashboard vai abrir em: `http://localhost:3000`
Acesse o link, vá em "Configurações" e cole o Token do seu Bot criado no [Discord Developer Portal](https://discord.com/developers/applications).

---

## ⚙️ 4. Configurando seu Bot

1. Acesse o **Dashboard** (via VPS, URL gerada ou localhost).
2. Clique na aba ⚙️ **Configurações**.
3. **Insira o Token do Bot** e crie uma **Senha de Admin** (para impedir que outros acessem o painel).
4. Clique em **Salvar Configurações**.
5. Clique no botão de **Ligar/Desligar Bot**.
6. Pronto! Assim que o indicador ficar verde, seu bot já estará rodando e os servidores em que ele está vão aparecer no gerenciador.

---

## 🛡️ Dúvidas Frequentes

- **"O bot desligou sozinho!"**
R: No Google AI Studio as instâncias desligam após um tempo. Por isso é importante seguir os passos Acima (1 e 2) para levar o código para uma VPS (Servidor Dedicado ou de Hospedagem) ou GitHub.
- **"As mensagens fixas sumiram após a hospedagem ser reiniciada!"**
R: Isso acontece quando você não monta o volume (disco). Utilizando o `docker-compose up -d` como ensinado acima ou usando uma VPS real, o `database.json` irá salvar tudo corretamente.