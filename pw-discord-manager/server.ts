import 'dotenv/config';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'fs';
import { Client, GatewayIntentBits, ChannelType, PermissionsBitField, AuditLogEvent, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, ModalBuilder, TextInputBuilder, TextInputStyle, StringSelectMenuBuilder, AttachmentBuilder, MessageType, ActivityType } from 'discord.js';

// Setup Express App
const app = express();
const PORT = 3000;
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Setup Uploads Directory
const UPLOADS_DIR = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR);
}
app.use('/uploads', express.static(UPLOADS_DIR));

// DB Helper functions for Persistence
const DB_FILE = path.join(process.cwd(), 'database.json');
function readDb() {
  try {
    if (fs.existsSync(DB_FILE)) {
      return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    }
  } catch (e) { console.error("Error reading database:", e); }
  return { botToken: '', adminPassword: '', welcomeConfigs: {}, dashboardLogs: {}, stickyMessages: {} };
}
function writeDb(data: any) {
  try {
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
  } catch (e) { console.error("Error writing database:", e); }
}
const dbMemory = readDb();

export interface DashboardLog {
  id: string;
  executor: string;
  executorRoles: string[];
  action: string;
  details: string;
  timestamp: string;
}

// Proxies or direct sync for the exported memory stores
export const dashboardLogs: Record<string, DashboardLog[]> = dbMemory.dashboardLogs || {};
export let stickyMessages: Record<string, any> = dbMemory.stickyMessages || {};

function syncDb() {
    dbMemory.dashboardLogs = dashboardLogs;
    dbMemory.welcomeConfigs = welcomeConfigs; // Linked later down below
    dbMemory.stickyMessages = stickyMessages;
    writeDb(dbMemory);
}

// Intercept old sync usage inside registerLog
async function getExecutor(guild: any, actionType: AuditLogEvent) {
  try {
     const logs = await guild.fetchAuditLogs({ limit: 1, type: actionType });
     const entry = logs.entries.first();
     if (entry && (Date.now() - entry.createdTimestamp) < 10000) {
        return entry.executor;
     }
  } catch(e) {}
  return null;
}

async function registerLog(guild: any, actionTypeInt: AuditLogEvent | null, actionName: string, details: string, customExecutor?: string) {
    let executorUser = null;
    if (actionTypeInt) {
        executorUser = await getExecutor(guild, actionTypeInt);
    }
    
    let executorName = customExecutor || "Sistema do Bot";
    let executorRolesStr: string[] = [];

    if (executorUser) {
        executorName = executorUser.tag;
        try {
           const member = await guild.members.fetch(executorUser.id);
           if (member) {
               executorRolesStr = member.roles.cache.map((r: any) => r.name).filter((n: string) => n !== '@everyone');
           }
        } catch(e) {}
    } else if (customExecutor) {
        // Se for dashboard, podemos assumir que é a administração via painel
        executorRolesStr = ["Administrator (Dashboard)"];
    }

    const logEntry: DashboardLog = {
        id: Math.random().toString(36).substring(7),
        action: actionName,
        executor: executorName,
        executorRoles: executorRolesStr,
        details,
        timestamp: new Date().toISOString()
    };
    
    if (!dashboardLogs[guild.id]) dashboardLogs[guild.id] = [];
    dashboardLogs[guild.id].unshift(logEntry);
    if (dashboardLogs[guild.id].length > 100) dashboardLogs[guild.id].pop(); // Mantem max de 100
    syncDb();

    // Send to discord channel '📋┃logs'
    try {
      const logChannel = guild.channels.cache.find((c: any) => c.name === '📋┃logs' && c.isTextBased());
      if (logChannel) {
        const embed = new EmbedBuilder()
          .setColor('#f59e0b')
          .setTitle(`📝 Log: ${actionName}`)
          .addFields(
              { name: 'Detalhes', value: details || 'Nenhum detalhe' },
              { name: 'Autor', value: executorName, inline: true },
              { name: 'Cargos do Autor', value: executorRolesStr.join(', ') || 'Nenhum', inline: true }
          )
          .setTimestamp();
        await logChannel.send({ embeds: [embed] });
      }
    } catch(e) {}
}

// Configurações do Bot Discord
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent,
  ]
});

client.on('ready', () => {
  console.log(`[Discord Bot] Online e conectado como ${client.user?.tag}`);

  // Set presence to appear as "Playing Perfect World"
  if (client.user) {
    client.user.setActivity('Perfect World', { type: ActivityType.Playing });
  }

  // Auto-patch the system channel for welcome messages so they stop going to chat-geral
  client.guilds.cache.forEach(async guild => {
     try {
       const welcomeChannel = guild.channels.cache.find(c => c.name === '👋┃recepção' || c.name === '👋┃seja-bem-vindo');
       if (welcomeChannel) {
           await guild.setSystemChannel(welcomeChannel as any);
       }
     } catch(e) { console.error(e); }
  });

  // Push Slash commands (registrando diretamente na Guild para aparecer imediatamente)
  client.guilds.cache.forEach(guild => {
     guild.commands.create({
       name: 'setup_pw',
       description: '[Apenas Admin] Monta a estrutura de canais e cargos do Perfect World.',
       defaultMemberPermissions: PermissionsBitField.Flags.Administrator
     }).catch(console.error);
     
     // [Auto-Resolve Hook] Patch automatico que a IA prometeu para os canais de Doação sem precisar formatar:
      const execPatch = async () => {
          try {
             // Emblema roles and logic patch
            let marechalRole = guild.roles.cache.find(r => r.name.includes('Marechal'));
            if (!marechalRole) {
                marechalRole = await guild.roles.create({ name: '👑 Marechal', color: '#FFFF00', hoist: true, permissions: [] });
            }

            // 🚩 SISTEMA DE CLÃS (New Category)
            let guildCat = guild.channels.cache.find(c => c.name.includes('SISTEMA DE CLÃS'));
            if (!guildCat) {
                guildCat = await guild.channels.create({ name: '🚩 SISTEMA DE CLÃS', type: ChannelType.GuildCategory });
            }

            const toCreateGuild = ['📥┃enviar-bandeira', '📊┃status-bandeira'];
            for (const name of toCreateGuild) {
                let chan = guild.channels.cache.find(c => c.name === name);
                if (!chan) {
                    await guild.channels.create({ name, type: ChannelType.GuildText, parent: guildCat.id });
                } else if ((chan as any).parentId !== guildCat.id) {
                    await (chan as any).setParent(guildCat.id).catch(()=>{});
                }
            }

            const staffCat = guild.channels.cache.find(c => c.name.includes('STAFF (OCULTO)'));
            if (staffCat) {
                const staffChannels = ['🛠️┃aprovacao-bandeiras', '📋┃logs-bandeiras', '📊┃painel-guilds'];
                for (const name of staffChannels) {
                    let chan = guild.channels.cache.find(c => c.name === name);
                    if (!chan) {
                        await guild.channels.create({ name, type: ChannelType.GuildText, parent: staffCat.id });
                    } else if ((chan as any).parentId !== staffCat.id) {
                        await (chan as any).setParent(staffCat.id).catch(()=>{});
                    }
                }
                
                // Enviar tutorial no painel-guilds se estiver vazio
                const painelGuilds = guild.channels.cache.find(c => c.name === '📊┃painel-guilds');
                if (painelGuilds && painelGuilds.isTextBased()) {
                    const messages = await painelGuilds.messages.fetch({ limit: 5 });
                    if (messages.size === 0) {
                        const embedTutorial = new EmbedBuilder()
                            .setTitle('🚀 Tutorial: Como aplicar Bandeiras no Patcher/Launcher')
                            .setDescription('Após aprovar um emblema, siga estes passos para que ele apareça no jogo:')
                            .addFields([
                                { name: '1. Preparação da Imagem', value: 'Abra a imagem no Photoshop/Photopea, redimensione para **32x32 pixels** e salve como **PNG**.' },
                                { name: '2. Conversão Técnica', value: 'Use o *NVIDIA Texture Tools* ou similar para converter o PNG para o formato **DDS**.' },
                                { name: '3. Localização no Cliente', value: 'Coloque o arquivo DDS na pasta: \`element/guild/flags/\` do seu cliente PW.' },
                                { name: '4. Nomenclatura', value: 'O nome deve seguir o padrão: \`guild_ID.dds\` (ou o ID correspondente no seu banco de dados).' },
                                { name: '5. Atualização do Launcher', value: 'Adicione o arquivo na lista do seu Patcher, aumente a versão do launcher e libere a atualização para os jogadores!' }
                            ])
                            .setColor('#3b82f6')
                            .setFooter({ text: 'Sistema Automático de Guilds' });
                        await painelGuilds.send({ embeds: [embedTutorial] });
                    }
                }
            }

            const infCat = guild.channels.cache.find(c => c.name === '📢 1. RECEPÇÃO');
            const parentId = infCat ? infCat.id : null;
            
            const toCreateRecepcao = ['🎁┃bau-donate', '🛡️┃kit-clã', '⚔️┃venda-set-99', '🔰┃emblema-de-guild'];
            for (const name of toCreateRecepcao) {
                if (!guild.channels.cache.some(c => c.name === name)) {
                    await guild.channels.create({ name, type: ChannelType.GuildText, parent: parentId });
                }
            }

            // Lock Emblema only for Marechal
            const submissionChannels = ['🔰┃emblema-de-guild', '📥┃enviar-bandeira'];
            for (const name of submissionChannels) {
                const chan = guild.channels.cache.find(c => c.name === name);
                if (chan && chan.isTextBased()) {
                    await (chan as any).permissionOverwrites.edit(guild.id, { SendMessages: false });
                    if (marechalRole) {
                        await (chan as any).permissionOverwrites.edit(marechalRole.id, { SendMessages: true });
                    }
                }
            }

         } catch(e) {}
     };
     execPatch();
  });
});

// Welcome Setup variables per Guild
export let welcomeConfigs: Record<string, any> = dbMemory.welcomeConfigs || {};
const getDefaultWelcome = () => ({
    text: "Olá {user}! Sinta-se em casa, leia as regras e aproveite sua jornada em nosso servidor de Perfect World.\n\nVocê é o membro número **#{memberCount}** de {server}!",
    logoUrl: "",
    color: "#4ade80"
});

client.on('guildMemberAdd', async (member) => {
  try {
    const guild = member.guild;
    const config = welcomeConfigs[guild.id] || getDefaultWelcome();
    await guild.channels.fetch().catch(() => {});
    let welcomeChannel = guild.channels.cache.find(c => c.name.includes('recepção') || c.name.includes('bem-vind'));
    if (!welcomeChannel) welcomeChannel = guild.channels.cache.find(c => c.name.includes('geral') || c.name.includes('general') || c.name.includes('chat'));
    if (!welcomeChannel) welcomeChannel = guild.channels.cache.filter((c: any) => c.isTextBased()).first();

    if (welcomeChannel && welcomeChannel.isTextBased()) {
      const defaultIcon = "https://cdn.discordapp.com/embed/avatars/0.png";
      const avatarUrl = member.user.displayAvatarURL({ size: 1024, extension: 'png', forceStatic: false }) || defaultIcon;

      const playerRole = guild.roles.cache.find((r: any) => r.name.includes('Player') || r.name.includes('Membro') || r.name.includes('Registrado'));
      if (playerRole) {
         await member.roles.add(playerRole).catch((e: any) => console.error("Erro ao dar cargo inicial:", e));
      }
      
      const parsedDesc = config.text
           .replace(/{user}/g, `<@${member.user.id}>`)
           .replace(/{memberCount}/g, String(guild.memberCount))
           .replace(/{server}/g, guild.name)
           .split('\n')
           .map((line: string) => line.trim() ? `### ${line.trim()}` : line)
           .join('\n');

      const embed = new EmbedBuilder()
          .setColor((config.color as any) || '#4ade80')
          .setTitle(`🎊 BEM-VINDO(A) AO SERVIDOR!`)
          .setDescription(parsedDesc)
          .setThumbnail(avatarUrl)
          .setTimestamp();

      const files: any[] = [];
      if (config.logoUrl) {
          if (config.logoUrl.startsWith('data:image/')) {
               const matches = config.logoUrl.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
               if (matches && matches.length === 3) {
                   const buffer = Buffer.from(matches[2], 'base64');
                   const extension = matches[1];
                   const attachment = new AttachmentBuilder(buffer, { name: `banner.${extension}` });
                   embed.setImage(`attachment://banner.${extension}`);
                   files.push(attachment);
               }
          } else if (config.logoUrl.startsWith('http')) {
               embed.setImage(config.logoUrl);
          }
      }

      await welcomeChannel.send({ content: `${member}`, embeds: [embed], files: files.length > 0 ? files : undefined });
    }
  } catch (err: any) {
    console.error("Erro ao enviar mensagem de boas vindas:", err);
  }
});

// -- LOGGING LISTENERS --
client.on('channelCreate', async (channel: any) => {
  if (!channel.guild) return;
  await registerLog(channel.guild, AuditLogEvent.ChannelCreate, 'Canal Criado', `O canal #${channel.name} foi criado.`);
});

client.on('channelDelete', async (channel: any) => {
  if (!channel.guild) return;
  await registerLog(channel.guild, AuditLogEvent.ChannelDelete, 'Canal Apagado', `O canal #${channel.name} foi apagado.`);
});

client.on('channelUpdate', async (oldChannel: any, newChannel: any) => {
  if (!newChannel.guild) return;
  if (oldChannel.name !== newChannel.name) {
    await registerLog(newChannel.guild, AuditLogEvent.ChannelUpdate, 'Canal Atualizado', `O canal ${oldChannel.name} mudou o nome para #${newChannel.name}.`);
  }
  if (oldChannel.topic !== newChannel.topic) {
    await registerLog(newChannel.guild, AuditLogEvent.ChannelUpdate, 'Tópico de Canal Alterado', `Tópico em #${newChannel.name} modificado.`);
  }
  if (oldChannel.parentId !== newChannel.parentId) {
    await registerLog(newChannel.guild, AuditLogEvent.ChannelUpdate, 'Canal Movido', `O canal #${newChannel.name} foi movido de categoria.`);
  }
});

client.on('roleCreate', async (role) => {
  await registerLog(role.guild, AuditLogEvent.RoleCreate, 'Cargo Criado', `O cargo @${role.name} foi criado.`);
});

client.on('roleDelete', async (role) => {
  await registerLog(role.guild, AuditLogEvent.RoleDelete, 'Cargo Apagado', `O cargo @${role.name} foi apagado.`);
});

client.on('roleUpdate', async (oldRole, newRole) => {
  if (oldRole.name !== newRole.name) {
    await registerLog(newRole.guild, AuditLogEvent.RoleUpdate, 'Cargo Atualizado', `Cargo ${oldRole.name} alterado para @${newRole.name}.`);
  } else if (oldRole.permissions.bitfield !== newRole.permissions.bitfield) {
    await registerLog(newRole.guild, AuditLogEvent.RoleUpdate, 'Permissões de Cargo Atualizadas', `Permissões modificadas no cargo @${newRole.name}.`);
  }
});

// Note: Precisa da intent de SERVER MEMBERS ativada no portal do dev para guildMemberRemove rodar!
client.on('guildMemberAdd', async (member) => {
  await registerLog(member.guild, null, '🎉 Membro Entrou', `O usuário ${member.user.tag} entrou no servidor.`);
});

client.on('guildMemberRemove', async (member) => {
  await registerLog(member.guild, AuditLogEvent.MemberKick, '🚪 Membro Saiu / Kickado', `O usuário ${member.user.tag} deixou o servidor.`);
});

client.on('guildMemberUpdate', async (oldMember, newMember) => {
  const guild = newMember.guild;
  // Check for nickname change
  if (oldMember.nickname !== newMember.nickname) {
    await registerLog(guild, AuditLogEvent.MemberUpdate, '👤 Nickname Alterado', `${newMember.user.tag}: de "${oldMember.nickname || 'Nenhum'}" para "${newMember.nickname || 'Nenhum'}"`);
  }
  // Check for role changes
  const addedRoles = newMember.roles.cache.filter(role => !oldMember.roles.cache.has(role.id));
  const removedRoles = oldMember.roles.cache.filter(role => !newMember.roles.cache.has(role.id));
  
  if (addedRoles.size > 0) {
    await registerLog(guild, AuditLogEvent.MemberRoleUpdate, '➕ Cargo Adicionado', `Cargos adicionados a ${newMember.user.tag}: ${addedRoles.map(r => r.name).join(', ')}`);
  }
  if (removedRoles.size > 0) {
    await registerLog(guild, AuditLogEvent.MemberRoleUpdate, '➖ Cargo Removido', `Cargos removidos de ${newMember.user.tag}: ${removedRoles.map(r => r.name).join(', ')}`);
  }
});

client.on('messageDelete', async (message) => {
  if (!message.guild || message.author?.bot) return;
  await registerLog(message.guild, AuditLogEvent.MessageDelete, '🗑️ Mensagem Deletada', `Mensagem de ${message.author?.tag} apagada em #${(message.channel as any).name}. Conteúdo: ${message.content?.substring(0, 100) || '[Anexo/Embed]'}`);
});

client.on('guildBanAdd', async (ban) => {
  await registerLog(ban.guild, AuditLogEvent.MemberBanAdd, '🔨 Membro Banido', `O usuário ${ban.user.tag} foi banido.`);
});

client.on('guildBanRemove', async (ban) => {
  await registerLog(ban.guild, AuditLogEvent.MemberBanRemove, '🔓 Banimento Removido', `O banimento de ${ban.user.tag} foi removido.`);
});

client.on('guildUpdate', async (oldGuild, newGuild) => {
  if (oldGuild.name !== newGuild.name) {
    await registerLog(newGuild, AuditLogEvent.GuildUpdate, '🏰 Servidor Renomeado', `Nome do servidor alterado de "${oldGuild.name}" para "${newGuild.name}".`);
  }
  if (oldGuild.icon !== newGuild.icon) {
    await registerLog(newGuild, AuditLogEvent.GuildUpdate, '🖼️ Ícone Alterado', `O ícone do servidor foi atualizado.`);
  }
});

// -- INTERACTION EVENT FOR TICKET SYSTEM --
client.on('interactionCreate', async (interaction) => {
  try {
    if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_open_select') {
      const selectedPriority = interaction.values[0]; // 'urgente', 'alta', 'baixa'
      
      const modal = new ModalBuilder()
         .setCustomId(`ticket_modal_${selectedPriority}`)
         .setTitle('Detalhes do Ticket');

      const descInput = new TextInputBuilder()
         .setCustomId('ticket_desc')
         .setLabel('Descrição do seu caso')
         .setStyle(TextInputStyle.Paragraph)
         .setPlaceholder('Ao abrir, você poderá enviar fotos/prints de comprovantes no chat.')
         .setRequired(true)
         .setMaxLength(1000);

      modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(descInput));
      await interaction.showModal(modal);
      return;
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('ticket_modal_')) {
      const prioridade = interaction.customId.replace('ticket_modal_', '');
      const descricao = interaction.fields.getTextInputValue('ticket_desc');
      const guild = interaction.guild;
      if (!guild) return;

      const staffRoles = Array.from(guild.roles.cache.values()).filter((r: any) => 
        r.permissions.has(PermissionsBitField.Flags.ManageMessages)
      );
      
      const overwrites: any[] = [
          { id: guild.id, deny: [PermissionsBitField.Flags.ViewChannel] }, // everyone n ve
          { id: interaction.user.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.AttachFiles, PermissionsBitField.Flags.ReadMessageHistory] }
      ];

      staffRoles.forEach((role: any) => {
          overwrites.push({ id: role.id, allow: [PermissionsBitField.Flags.ViewChannel, PermissionsBitField.Flags.SendMessages] });
      });

      const supCat = guild.channels.cache.find(c => c.name === '🆘 3. SUPORTE' && c.type === ChannelType.GuildCategory);

      const ticketChannel = await guild.channels.create({
          name: `🎫┃ticket-de-${interaction.user.username.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 20)}`,
          type: ChannelType.GuildText,
          parent: supCat ? supCat.id : null,
          permissionOverwrites: overwrites
      });

      // Send greeting in new Ticket Channel
      const btnRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
              .setCustomId('ticket_reply_btn')
              .setLabel('💬 Responder')
              .setStyle(ButtonStyle.Primary),
          new ButtonBuilder()
              .setCustomId('ticket_close_btn')
              .setLabel('🔒 Fechar Ticket')
              .setStyle(ButtonStyle.Danger)
      );

      const embedColor = prioridade === 'urgente' ? '#FF0000' : prioridade === 'alta' ? '#FFA500' : '#4ade80';
      const embed = new EmbedBuilder()
          .setColor(embedColor)
          .setTitle(`Ticket Criado - ${interaction.user.tag}`)
          .setDescription(`Olá ${interaction.user}!\n\nDevido às novas diretrizes de privacidade do Discord, para falar com o suporte utilize o botão **"💬 Responder"** abaixo.\nSua mensagem será enviada instantaneamente para a equipe técnica analisar.`)
          .addFields(
              { name: 'Prioridade', value: prioridade.toUpperCase(), inline: true },
              { name: 'Descrição Rápida', value: descricao }
          )
          .setTimestamp();

      await ticketChannel.send({ content: `${interaction.user}`, embeds: [embed], components: [btnRow] });

      // Retornar ao modal original
      await interaction.reply({ content: `✅ **Seu ticket foi criado ali em cima!** Entre lá e mande suas prints do caso clicando aqui: ${ticketChannel}`, ephemeral: true });

      // ALERT STAFF CHANNEL E CRIAR THREAD ESPELHO
      const staffChannel = guild.channels.cache.find(c => c.name === '🎫┃tickets-staff');
      if (staffChannel && staffChannel.isTextBased()) {
          const alertEmbed = new EmbedBuilder()
              .setColor(embedColor)
              .setTitle('🚨 Novo Ticket (Painel Espelhado)')
              .setDescription(`O jogador **${interaction.user.tag}** abriu um chamado com prioridade \`${prioridade.toUpperCase()}\`.\n\n**Tudo que você responder DENTRO DESTA TÓPICO será automaticamente enviado para o painel do ${interaction.user.tag}.**`)
              .addFields(
                  { name: 'Descrição via Fórum', value: descricao, inline: false },
                  { name: 'Canal Fonte', value: `<#${ticketChannel.id}>`, inline: false }
              )
              .setTimestamp();
          
          const staffAlertMsg = await staffChannel.send({ embeds: [alertEmbed] });
          const staffThread = await staffAlertMsg.startThread({
              name: `Resposta-${interaction.user.username.slice(0,10)}`,
              autoArchiveDuration: 1440,
              reason: 'Tópico Espelho de Ticket de Suporte'
          });

          // Grava a amarração do Ticket na Tópico usando o Topic nativo do canal do Discord para não esquecermos no Restart
          await ticketChannel.edit({ topic: `StaffThreadId:${staffThread.id}` });
          await staffThread.send({ 
              components: [btnRow], 
              content: 'A equipe de Suporte pode começar a responder aqui mesmo. *(Utilize o botão Responder para falar com o jogador).*' 
          });
      }
    }

    if (interaction.isButton() && interaction.customId === 'ticket_reply_btn') {
        const modal = new ModalBuilder()
            .setCustomId('modal_ticket_reply')
            .setTitle('Responder Ticket');
        
        const replyInput = new TextInputBuilder()
            .setCustomId('reply_text')
            .setLabel('SUA MENSAGEM')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setPlaceholder('Digite aqui sua resposta...');

        modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(replyInput));
        await interaction.showModal(modal);
        return;
    }

    if (interaction.isModalSubmit() && interaction.customId === 'modal_ticket_reply') {
        const text = (interaction as any).fields.getTextInputValue('reply_text');
        const channel = interaction.channel as any;
        const isStaffThread = channel.isThread && channel.isThread();
        
        if (isStaffThread) {
            // Staff -> Player
            const guild = interaction.guild;
            if (guild) {
                const playerTicket = guild.channels.cache.find(c => c.type === ChannelType.GuildText && (c as any).topic && (c as any).topic.includes(`StaffThreadId:${channel.id}`));
                if (playerTicket && playerTicket.isTextBased()) {
                    await playerTicket.send(`**[SUPORTE] ${interaction.user.username}:** ${text}`);
                    await interaction.reply({ content: '✅ Resposta enviada ao jogador!', ephemeral: true });
                } else {
                    await interaction.reply({ content: '❌ Erro: Canal do jogador não encontrado.', ephemeral: true });
                }
            }
        } else {
            // Player -> Staff
            const topic = channel.topic || '';
            if (topic.includes('StaffThreadId:')) {
                const threadId = topic.split('StaffThreadId:')[1].trim();
                const staffThread = interaction.guild?.channels.cache.get(threadId) as any;
                if (staffThread && staffThread.isTextBased()) {
                    await staffThread.send(`**[JOGADOR] ${interaction.user.username}:** ${text}`);
                    await interaction.reply({ content: '✅ Sua mensagem foi enviada à equipe!', ephemeral: true });
                } else {
                    await interaction.reply({ content: '❌ Erro: Equipe de suporte não disponível no momento.', ephemeral: true });
                }
            }
        }
        return;
    }

    if (interaction.isButton() && interaction.customId === 'ticket_close_btn') {
      const isStaffThread = interaction.channel?.isThread();
      const channel = interaction.channel as any;
      
      await interaction.reply({ content: '🔒 O ticket foi considerado concluído e será apagado em 5 segundos... (as conversas de ambos os lados sumirão)' });
      
      setTimeout(async () => {
         try {
            if (isStaffThread) {
               // Encontra a origem espelho do usuário pesquisando no mapa pelo topico
               const guild = interaction.guild;
               if (guild) {
                  const sourceTicket = guild.channels.cache.find(c => c.type === ChannelType.GuildText && (c as any).topic && (c as any).topic.includes(`StaffThreadId:${channel.id}`));
                  if (sourceTicket) await sourceTicket.delete().catch(()=>{});
               }
               await channel.delete().catch(()=>{});
            } else {
               // Encontra o topico staff espelho se ele estiver no canal playar origem 
               const topicObj = channel.topic;
               if (topicObj && topicObj.includes('StaffThreadId:')) {
                   const tId = topicObj.split('StaffThreadId:')[1].trim();
                   const staffThreadChan = interaction.guild?.channels.cache.get(tId);
                   if (staffThreadChan) await staffThreadChan.delete().catch(()=>{});
               }
               await channel.delete().catch(()=>{});
            }
         } catch(e) {}
      }, 5000);
    }
  } catch (err) {
    console.error("Erro na interaction do ticket:", err);
    const intr = interaction as any;
    if (!intr.replied) await intr.reply({ content: "Ocorreu um erro interno ao processar seu ticket. Tente mais tarde.", ephemeral: true }).catch(() => {});
  }

   // --- INTERAÇÕES DE EMBLEMA DE GUILD ---
  try {
     // Abrir Modal para Nome do Clã
     if (interaction.isButton() && interaction.customId.startsWith('emblema_name_modal_')) {
         const attachmentId = interaction.customId.replace('emblema_name_modal_', '');
         const modal = new ModalBuilder()
            .setCustomId(`modal_submit_name_${attachmentId}`)
            .setTitle('🛡️ Detalhes da sua Guilda');
         
         const nameInput = new TextInputBuilder()
            .setCustomId('guild_name')
            .setLabel('NOME DO SEU CLã (PW)')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setMaxLength(25)
            .setPlaceholder('Ex: DragonSlayer');

         const loginInput = new TextInputBuilder()
            .setCustomId('account_login')
            .setLabel('LOGIN DA SUA CONTA (JOGO)')
            .setStyle(TextInputStyle.Short)
            .setRequired(true)
            .setPlaceholder('Seu login secreto do painel...');

         modal.addComponents(
             new ActionRowBuilder<TextInputBuilder>().addComponents(nameInput),
             new ActionRowBuilder<TextInputBuilder>().addComponents(loginInput)
         );
         await interaction.showModal(modal);
         return;
     }

     // Receber Submissão de Nome (Modal)
     if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_submit_name_')) {
          const attachmentId = interaction.customId.replace('modal_submit_name_', '');
          const guildName = (interaction as any).fields.getTextInputValue('guild_name');
          const accountLogin = (interaction as any).fields.getTextInputValue('account_login');
          const attachmentUrl = (client as any).emblemCache?.get(attachmentId);

          if (!attachmentUrl) {
              await interaction.reply({ content: "❌ Ocorreu um erro ao recuperar a foto. Envie novamente imagem no canal.", ephemeral: true });
              return;
          }

          const aprovacaoChannel = interaction.guild?.channels.cache.find(c => c.name === '🛠️┃aprovacao-bandeiras');
          if (aprovacaoChannel && aprovacaoChannel.isTextBased()) {
              const embed = new EmbedBuilder()
                  .setTitle('📥 Solicitação de Aprovação de Emblema')
                  .setDescription(`**Marechal/Autor:** <@${interaction.user.id}>\n**Nome do Clã:** \`${guildName}\`\n**Login Informado:** ||${accountLogin}||\n\n*A imagem solicitada está anexada abaixo. Analise e decida aprovar ou rejeitar.*`)
                  .setImage(attachmentUrl)
                  .setColor('#f59e0b')
                  .setTimestamp();
              
              const btnAprovar = new ButtonBuilder().setCustomId(`emblema_approve_${interaction.user.id}`).setLabel('Aprovar Emblema').setStyle(ButtonStyle.Success).setEmoji('✅');
              const btnRejeitar = new ButtonBuilder().setCustomId(`emblema_reject_${interaction.user.id}`).setLabel('Rejeitar Emblema').setStyle(ButtonStyle.Danger).setEmoji('❌');
              const row = new ActionRowBuilder<ButtonBuilder>().addComponents(btnAprovar, btnRejeitar);

              await aprovacaoChannel.send({ embeds: [embed], components: [row] });
              
              await interaction.reply({ content: `✅ Parabéns! O emblema do clã **${guildName}** foi enviado para avaliação da Staff!\nAcompanhe o laudo no canal <#${interaction.guild?.channels.cache.find(c => c.name==='📊┃status-bandeira')?.id || 'Status'}>.`, ephemeral: true });
              
              // Limpar cache
              (client as any).emblemCache?.delete(attachmentId);
          } else {
              await interaction.reply({ content: "❌ O canal de aprovação não foi encontrado.", ephemeral: true });
          }
          return;
     }

     // APROVAR
     if (interaction.isButton() && interaction.customId.startsWith('emblema_approve_')) {
         const userId = interaction.customId.replace('emblema_approve_', '');
         
         const oldEmbed = interaction.message.embeds[0];
         const embed = EmbedBuilder.from(oldEmbed as any);
         embed.setColor('#4ade80').setTitle('✅ Emblema Aprovado');
         
         await (interaction as any).update({ embeds: [embed], components: [] }).catch(() => {});
         
         const statusChannel = interaction.guild?.channels.cache.find(c => c.name === '📊┃status-bandeira');
         if (statusChannel && statusChannel.isTextBased()) {
             await statusChannel.send(`✅ O emblema do clã submetido por <@${userId}> foi **APROVADO** pela Equipe.\n*(Aguarde as próximas atualizações de Patch do jogo).*`);
         }
     }

     // PREPARAR REJEIÇÃO (Abrir Modal)
     if (interaction.isButton() && interaction.customId.startsWith('emblema_reject_')) {
         const userId = interaction.customId.replace('emblema_reject_', '');
         const modal = new ModalBuilder()
            .setCustomId(`modal_reject_emblema_${userId}`)
            .setTitle('Motivo da Rejeição');
            
         const input = new TextInputBuilder()
            .setCustomId('reason')
            .setLabel('Por que foi rejeitado?')
            .setStyle(TextInputStyle.Paragraph)
            .setRequired(true)
            .setPlaceholder('Ex: Tamanho da imagem errado, conteúdo impróprio...');
            
         modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(input));
         await interaction.showModal(modal);
     }

     // PROCESSAR REJEIÇÃO (Recebeu Modal)
     if (interaction.isModalSubmit() && interaction.customId.startsWith('modal_reject_emblema_')) {
         const userId = interaction.customId.replace('modal_reject_emblema_', '');
         const reason = (interaction as any).fields.getTextInputValue('reason');
         
         const oldEmbed = interaction.message?.embeds[0];
         if (oldEmbed) {
            const embed = EmbedBuilder.from(oldEmbed as any);
            embed.setColor('#ef4444').setTitle('❌ Emblema Rejeitado').addFields([{ name: 'Motivo', value: reason }]);
            await (interaction as any).update({ embeds: [embed], components: [] }).catch(() => {});
         }

         const statusChannel = interaction.guild?.channels.cache.find(c => c.name === '📊┃status-bandeira');
         if (statusChannel && statusChannel.isTextBased()) {
             await statusChannel.send(`❌ O emblema submetido por <@${userId}> foi **REJEITADO**.\n**Motivo:** ${reason}`);
         }
     }
  } catch(e) {
      console.error("Guild Emblema interaction err", e);
  }
  
});

async function runPWSetup(guild: any) {
    // --- 1. SALVAR CANAIS E CARGOS ANTIGOS PARA APAGAR DEPOIS ---
    const oldChannels = Array.from(guild.channels.cache.values());
    const oldRoles = Array.from(guild.roles.cache.values()).filter((r: any) => r.id !== guild.id && r.name !== '@everyone' && r.editable && !r.managed);

    // --- 2. PREPARAR CARGOS BÁSICOS E PERMISSÕES (ESTRUTURA PW PROFISSIONAL) ---
    // Limpar as permissões do @everyone para segurança nativa
    await guild.roles.everyone.setPermissions([
      PermissionsBitField.Flags.ViewChannel,
      PermissionsBitField.Flags.SendMessages,
      PermissionsBitField.Flags.ReadMessageHistory,
      PermissionsBitField.Flags.Connect,
      PermissionsBitField.Flags.Speak
    ]).catch(() => console.log('Não foi possível alterar @everyone'));

    // Administração (Acesso total + dar cargos)
    const [donoRole, adminRole, devRole, testerRole] = await Promise.all([
      guild.roles.create({ name: '👑 Dono', color: '#FF0000', permissions: [PermissionsBitField.Flags.Administrator], reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '🛠️ Administrador', color: '#FF0000', permissions: [PermissionsBitField.Flags.Administrator], reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '🔧 Desenvolvedor', color: '#FF0000', permissions: [PermissionsBitField.Flags.Administrator], reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '🧪 Tester / QA', color: '#FF0000', permissions: [PermissionsBitField.Flags.ViewChannel], reason: 'Setup PW', hoist: true })
    ]);

    // Equipe (Staff) - Permissões de moderação, mas NÃO podem dar cargos
    const staffPerms = [PermissionsBitField.Flags.ManageMessages, PermissionsBitField.Flags.KickMembers, PermissionsBitField.Flags.BanMembers, PermissionsBitField.Flags.MuteMembers, PermissionsBitField.Flags.MoveMembers];
    const [gmRole, modRole, supRole, cmRole] = await Promise.all([
      guild.roles.create({ name: '⚖️ GM (Game Master)', color: '#FFA500', permissions: staffPerms, reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '🛡️ Moderador', color: '#FFA500', permissions: staffPerms, reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '💬 Suporte', color: '#FFA500', permissions: [PermissionsBitField.Flags.ManageMessages], reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '📢 Community Manager', color: '#FFA500', reason: 'Setup PW', hoist: true })
    ]);

    // Usuários
    const [playerRole, marechalRole, vipRole, streamerRole] = await Promise.all([
      guild.roles.create({ name: '🎮 Player', color: '#3498DB', reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '👑 Marechal', color: '#FFFF00', reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '💎 VIP', color: '#3498DB', reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '🌟 Streamer / Parceiro', color: '#3498DB', reason: 'Setup PW', hoist: true })
    ]);

    // Outros
    const [botRoleConfig, mutedRole] = await Promise.all([
      guild.roles.create({ name: '🤖 Bot', color: '#2C2F33', reason: 'Setup PW', hoist: true }),
      guild.roles.create({ name: '🚫 Muted (Silenciado)', color: '#2C2F33', reason: 'Setup PW', hoist: true })
    ]);

    const everyId = guild.id;

    // --- 3. ESTRUTURA DE CATEGORIAS E CANAIS ---

    // 1. RECEPÇÃO (Somente leitura para membros normais)
    const infoCat = await guild.channels.create({
      name: '📢 1. RECEPÇÃO', 
      type: ChannelType.GuildCategory,
      permissionOverwrites: [{ id: everyId, deny: [PermissionsBitField.Flags.SendMessages] }] // @everyone não envia, Admin tudo
    });
    const welcomeChannel = await guild.channels.create({ name: '👋┃recepção', type: ChannelType.GuildText, parent: infoCat.id });
    await Promise.all([
      guild.channels.create({ name: '📜┃regras', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '📢┃anúncios', type: ChannelType.GuildText, parent: infoCat.id }),
      // Doações e Loja mudaram para a Categoria Recepção
      guild.channels.create({ name: '🎁┃bau-donate', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '🛡️┃kit-clã', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '⚔️┃venda-set-99', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '🔰┃emblema-de-guild', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '📥┃download', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '🔧┃atualizações', type: ChannelType.GuildText, parent: infoCat.id }),
      guild.channels.create({ name: '📊┃status-servidor', type: ChannelType.GuildText, parent: infoCat.id })
    ]);

    // Configura o canal oficial do Discord (System Channel) para ser o recepção
    try {
       await guild.setSystemChannel(welcomeChannel as any);
    } catch(e) { console.error("Falha ao definir canal de avisos do sistema", e); }

    // 2. COMUNIDADE (Todos interagem)
    const comCat = await guild.channels.create({
      name: '💬 2. COMUNIDADE', 
      type: ChannelType.GuildCategory,
      permissionOverwrites: [
        { id: mutedRole.id, deny: [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.Speak] } // Muted não envia
      ]
    });
    const mainChat = await guild.channels.create({ name: '💬┃chat-geral', type: ChannelType.GuildText, parent: comCat.id });
    await Promise.all([
      guild.channels.create({ name: '🖼️┃mídia', type: ChannelType.GuildText, parent: comCat.id }),
      guild.channels.create({ name: '❓┃dúvidas', type: ChannelType.GuildText, parent: comCat.id }),
      guild.channels.create({ name: '🎉┃off-topic', type: ChannelType.GuildText, parent: comCat.id })
    ]);

    // 3. SUPORTE
    const supCat = await guild.channels.create({ name: '🆘 3. SUPORTE', type: ChannelType.GuildCategory });
    await guild.channels.create({ name: '🎫┃abrir-ticket', type: ChannelType.GuildText, parent: supCat.id });
    
    const staffRolesArr = [donoRole.id, adminRole.id, devRole.id, gmRole.id, modRole.id, supRole.id];
    const staffViewOverwrites = staffRolesArr.map((id: string) => ({id, allow: [PermissionsBitField.Flags.ViewChannel]}));
    
    await guild.channels.create({ 
      name: '📂┃tickets', 
      type: ChannelType.GuildText, 
      parent: supCat.id,
      permissionOverwrites: [ { id: everyId, deny: [PermissionsBitField.Flags.ViewChannel] }, ...staffViewOverwrites ] 
    });

    // 4. JOGO (Perfect World)
    const jogoCat = await guild.channels.create({
      name: '⚔️ 4. JOGO (Perfect World)', 
      type: ChannelType.GuildCategory,
      permissionOverwrites: [ { id: mutedRole.id, deny: [PermissionsBitField.Flags.SendMessages] } ]
    });
    await Promise.all([
      guild.channels.create({ name: '🗺️┃guias', type: ChannelType.GuildText, parent: jogoCat.id }),
      guild.channels.create({ name: '🏹┃classes', type: ChannelType.GuildText, parent: jogoCat.id }),
      guild.channels.create({ name: '💰┃trade', type: ChannelType.GuildText, parent: jogoCat.id }),
      guild.channels.create({ name: '🏆┃eventos', type: ChannelType.GuildText, parent: jogoCat.id }),
      guild.channels.create({ name: '🧙┃guildas', type: ChannelType.GuildText, parent: jogoCat.id })
    ]);

    // 5. VOZ
    const vozCat = await guild.channels.create({
      name: '🎙️ 5. VOZ', 
      type: ChannelType.GuildCategory,
      permissionOverwrites: [ { id: mutedRole.id, deny: [PermissionsBitField.Flags.Speak] } ]
    });
    await Promise.all([
      guild.channels.create({ name: '🔊 Geral', type: ChannelType.GuildVoice, parent: vozCat.id }),
      guild.channels.create({ name: '🔊 Dungeon', type: ChannelType.GuildVoice, parent: vozCat.id }),
      guild.channels.create({ name: '🔊 Guild', type: ChannelType.GuildVoice, parent: vozCat.id })
    ]);

    // 6. SISTEMA DE CLÃS
    const clanCat = await guild.channels.create({ name: '🚩 6. SISTEMA DE CLÃS', type: ChannelType.GuildCategory });
    const sendEmblemChan = await guild.channels.create({ 
      name: '📥┃enviar-bandeira', 
      type: ChannelType.GuildText, 
      parent: clanCat.id,
      permissionOverwrites: [
        { id: everyId, deny: [PermissionsBitField.Flags.SendMessages] },
        { id: marechalRole.id, allow: [PermissionsBitField.Flags.SendMessages] }
      ]
    });
    await guild.channels.create({ name: '📊┃status-bandeira', type: ChannelType.GuildText, parent: clanCat.id });

    // 7. STAFF (OCULTO)
    const ocultaCat = await guild.channels.create({
      name: '🔒 7. STAFF (OCULTO)', 
      type: ChannelType.GuildCategory,
      permissionOverwrites: [ { id: everyId, deny: [PermissionsBitField.Flags.ViewChannel] }, ...staffViewOverwrites ]
    });
    await Promise.all([
      guild.channels.create({ name: '🛠️┃staff-chat', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '🛠️┃aprovacao-bandeiras', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '📋┃logs-bandeiras', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '📊┃painel-guilds', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '📋┃logs', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '🚨┃denúncias', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '🎫┃tickets-staff', type: ChannelType.GuildText, parent: ocultaCat.id }),
      guild.channels.create({ name: '⚙️┃configurações', type: ChannelType.GuildText, parent: ocultaCat.id })
    ]);

    // --- APAGAR DADOS ANTIGOS APÓS O SUCESSO ---
    await Promise.all(oldChannels.map((channel: any) => channel.delete().catch(() => {})));
    await Promise.all(oldRoles.map((role: any) => role.delete().catch(() => {})));

    // --- ENVIAR MENSAGEM DE TICKET INICIAL PARA ABRIR TICKET ---
    const ticketChannelInit = guild.channels.cache.find((c: any) => c.name === '🎫┃abrir-ticket' && c.type === ChannelType.GuildText);
    if (ticketChannelInit && ticketChannelInit.isTextBased()) {
       const embed = new EmbedBuilder()
         .setTitle('🎫 Suporte e Atendimento')
         .setDescription('Precisa de ajuda ou encontrou um problema no servidor ou no jogo?\nNossa equipe técnica e suportes estão prontos para te atender.\n\n**Escolha a prioridade da sua situação no menu abaixo para darmos início (você poderá enviar fotos em seguida):**')
         .setColor('#3498DB');

       const select = new StringSelectMenuBuilder()
         .setCustomId('ticket_open_select')
         .setPlaceholder('Escolha o nível de prioridade...')
         .addOptions([
             { label: 'Urgente', value: 'urgente', description: 'Problemas graves, invasão, bugs críticos do game.', emoji: '🔴' },
             { label: 'Alta', value: 'alta', description: 'Problema na sua conta ou doação.', emoji: '🟠' },
             { label: 'Baixa', value: 'baixa', description: 'Dúvidas gerais sobre o jogo ou denúncias.', emoji: '🟢' }
         ]);
       await ticketChannelInit.send({ embeds: [embed], components: [new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(select)] }).catch(console.error);
    }

    const msgSucesso = `✅ **Estrutura Profissional de Perfect World montada com sucesso!**\n> 🧹 O servidor anterior foi limpo e formatado.\n> 🛡️ Cargos básicos criados com as cores corretas (Vermelho=Admin, Laranja=Staff, Azul=Player).\n> 📂 Todas as categorias e as permissões de Muted/Staff foram aplicadas!`;
    await mainChat.send(msgSucesso).catch(() => {});
}

client.on('messageCreate', async (message) => {
  // WORKAROUND: Tratar sistema de Welcome Bypassando o Intent "GuildMembers"
  if (message.type === MessageType.UserJoin) {
      try {
          const guild = message.guild;
          if (!guild) return;
          await guild.channels.fetch().catch(() => {});
          let welcomeChannel = guild.channels.cache.find(c => c.name.includes('recepção') || c.name.includes('bem-vind'));
          if (!welcomeChannel) welcomeChannel = guild.channels.cache.find(c => c.name.includes('geral') || c.name.includes('general') || c.name.includes('chat'));
          if (!welcomeChannel) welcomeChannel = guild.channels.cache.filter((c: any) => c.isTextBased()).first();

          const config = welcomeConfigs[guild.id] || getDefaultWelcome();
          if (welcomeChannel && welcomeChannel.isTextBased()) {
            const defaultIcon = "https://cdn.discordapp.com/embed/avatars/0.png";
            const avatarUrl = message.author.displayAvatarURL({ size: 1024, extension: 'png', forceStatic: false }) || defaultIcon;
            
            const playerRole = guild.roles.cache.find((r: any) => r.name.includes('Player') || r.name.includes('Membro') || r.name.includes('Registrado'));
            if (playerRole) {
               try {
                  const member = await guild.members.fetch(message.author.id);
                  if (member) await member.roles.add(playerRole).catch((e: any) => console.error("Erro ao dar cargo inicial bypass:", e));
               } catch(e){}
            }

            const parsedDesc = config.text
                 .replace(/{user}/g, `<@${message.author.id}>`)
                 .replace(/{memberCount}/g, String(guild.memberCount))
                 .replace(/{server}/g, guild.name)
                 .split('\n')
                 .map((line: string) => line.trim() ? `### ${line.trim()}` : line)
                 .join('\n');

            const embed = new EmbedBuilder()
                .setColor((config.color as any) || '#4ade80')
                .setTitle(`🎊 BEM-VINDO(A) AO SERVIDOR!`)
                .setDescription(parsedDesc)
                .setThumbnail(avatarUrl)
                .setTimestamp();

            const files: any[] = [];
            if (config.logoUrl) {
                if (config.logoUrl.startsWith('data:image/')) {
                     const matches = config.logoUrl.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
                     if (matches && matches.length === 3) {
                         const buffer = Buffer.from(matches[2], 'base64');
                         const extension = matches[1];
                         const attachment = new AttachmentBuilder(buffer, { name: `banner.${extension}` });
                         embed.setImage(`attachment://banner.${extension}`);
                         files.push(attachment);
                     }
                } else if (config.logoUrl.startsWith('http')) {
                     embed.setImage(config.logoUrl);
                }
            }

            await welcomeChannel.send({ content: `${message.author}`, embeds: [embed], files: files.length > 0 ? files : undefined });
          }
      } catch(err) {
         console.error("Welcome Error bypass", err);
      }
      return;
  }

  if (message.author.bot || !message.guild) return;

  const channel = message.channel as any;
  
  // --- SUBMISSÃO DE EMBLEMAS DA GUILD ---
  if (channel.name === '🔰┃emblema-de-guild' || channel.name === '📥┃enviar-bandeira') {
      const attachment = message.attachments.first();
      
      // Auto-Delete everything and send ephemeral-like response if wrong
      await message.delete().catch(()=>{});

      if (!attachment) {
          const warn = await channel.send(`❌ <@${message.author.id}>, você deve anexar a **IMAGEM (32x32 PNG/BMP)** do seu emblema.`);
          setTimeout(() => warn.delete().catch(()=>{}), 10000);
          return;
      }

      // Envia botão para definir o nome (já que sem Intent não lemos o texto da msg inicial)
      const embed = new EmbedBuilder()
          .setColor('#3b82f6')
          .setTitle('🛡️ Quase lá! Complete sua solicitação')
          .setDescription(`Olá <@${message.author.id}>, recebi sua imagem!\n\nPara completar a solicitação da bandeira, clique no botão abaixo para informar o **NOME DO SEU CLÃ** e o **SEU LOGIN** na conta.`)
          .setThumbnail(attachment.url);

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
              .setCustomId(`emblema_name_modal_${attachment.id}`)
              .setLabel('Preencher Informações')
              .setStyle(ButtonStyle.Primary)
              .setEmoji('✏️')
      );

      // Armazenar a URL do anexo temporariamente ou usar a ID
      (client as any).emblemCache = (client as any).emblemCache || new Map();
      (client as any).emblemCache.set(attachment.id, attachment.url);

      const msg = await channel.send({ embeds: [embed], components: [row] });
      setTimeout(() => msg.delete().catch(()=>{}), 60000); // 1 minuto para preencher
      return;
  }

  const isPlayerTicket = channel.name && (channel.name.startsWith('🎫-ticket') || channel.name.startsWith('ticket-') || channel.name.includes('ticket-de-'));
  const isStaffThread = channel.isThread && channel.isThread();

  try {
     // A lógica de espelhamento automático via digitação direta foi desativada.
     // Motivo: Sem a Intent 'MessageContent', o bot não consegue ler o conteúdo da mensagem.
     // Solução Automática: Agora utilizamos o botão "💬 Responder" para garantir que funcione para todos os usuários sem configuração extra.
  } catch(e) {
     // console.error("Mirror message error", e);
  }

  // Como o Intent de "Message Content" pode estar desativado para evitar crashes, 
  // checamos se o usuário mencionou o bot e escreveu "setup_pw", ou permitimos o padrão se o intent estiver ligado.
  const content = message.content.trim();
  const botId = client.user?.id;
  const isMentionSetup = botId && message.mentions.has(botId) && content.includes('setup_pw');
  const isPrefixSetup = content.startsWith('!setup_pw');

  // Comando de setup do Servidor de Perfect World (Legado)
  if (isMentionSetup || isPrefixSetup) {
    if (!message.member?.permissions.has(PermissionsBitField.Flags.Administrator)) {
      await message.reply("❌ Você precisa ter a permissão de `Administrador` no Discord para usar este comando.");
      return;
    }

    try {
      await message.reply(`⚠️ **Atenção:** Iniciando a **Limpeza e Formatação Profissional** do servidor para **Perfect World**...\n*(Serão apagados os canais antigos para a nova instalação. Aguarde alguns segundos...)*`);
      const guild = message.guild;
      await runPWSetup(guild);
    } catch (err) {
      console.error(err);
      await message.reply("❌ Ocorreu um erro crítico ao formatar o servidor. Eu preciso ter permissão total (e minha tag/cargo do bot precisa estar acima de todas as outras na lista de Cargos do Servidor).");
    }
  }

  // --- STICKY MESSAGE LOGIC ---
  try {
     const channelId = message.channelId;
     const guildId = message.guild?.id;
     if (guildId && stickyMessages[guildId] && stickyMessages[guildId][channelId]) {
         const sticky = stickyMessages[guildId][channelId];
         // Only trigger if the message is NOT from the bot itself sending this exact sticky
         if (message.author.id !== client.user?.id) {
             const channel = message.channel as any;
             // Try to delete old
             if (sticky.lastMessageId) {
                try {
                   const oldMsg = await channel.messages.fetch(sticky.lastMessageId);
                   if (oldMsg) await oldMsg.delete();
                } catch(e) {}
             }
             // Re-send it
             const embed = new EmbedBuilder().setColor('#3b82f6').setTimestamp();
             if (sticky.title) embed.setTitle(sticky.title);
             if (sticky.content) embed.setDescription(sticky.content);

             const payload: any = { embeds: [embed] };
             if (sticky.imageBase64) {
                 try {
                     let base64Data = sticky.imageBase64;
                     let extension = 'png';
                     if (base64Data.includes(';base64,')) {
                         const parts = base64Data.split(';base64,');
                         base64Data = parts[1];
                         extension = parts[0].split(':')[1].split('/')[1] || 'png';
                     }
                     const buffer = Buffer.from(base64Data, 'base64');
                     const attachment = new AttachmentBuilder(buffer, { name: `sticky.${extension}` });
                     embed.setImage(`attachment://sticky.${extension}`);
                     payload.files = [attachment];
                 } catch(e){}
             }
             const newMsg = await channel.send(payload);
             sticky.lastMessageId = newMsg.id;
             syncDb();
         }
     }
  } catch(e) {}
});

client.on('interactionCreate', async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  if (interaction.commandName === 'setup_pw') {
    if (!interaction.memberPermissions?.has(PermissionsBitField.Flags.Administrator)) {
      await interaction.reply({ content: "❌ Você não tem permissão para usar este comando. Apenas Administradores.", ephemeral: true });
      return;
    }
    
    await interaction.reply({ content: `⚠️ **Atenção:** Iniciando a **Limpeza e Formatação Profissional** do servidor para **Perfect World**...\n*(Serão apagados os canais antigos para a nova instalação. Aguarde alguns segundos...)*` });
    try {
       if (interaction.guild) {
         await runPWSetup(interaction.guild);
       }
    } catch (err) {
       console.error(err);
       await interaction.followUp("❌ Ocorreu um erro crítico ao formatar o servidor. Verifique se o meu cargo está no topo da hierarquia de regras do servidor.");
    }
  }
});

async function startServer() {
  const getGuild = (req: any) => {
    const guildId = req.headers['x-guild-id'];
    if (guildId) return client.guilds.cache.get(guildId as any);
    return client.guilds.cache.first();
  };

  // Auth Middleware
  const requireAuth = (req: any, res: any, next: any) => {
    if (req.method === 'OPTIONS') return next();
    if (req.path === '/api/auth/login' || req.path === '/api/bot/status' || req.path === '/api/health') return next();
    
    // Skip auth if no password configures
    if (!dbMemory.adminPassword) return next();
    
    const token = req.headers['x-admin-password'];
    if (token !== dbMemory.adminPassword) {
      return res.status(401).json({ error: 'Acesso Negado: Painel Bloqueado.' });
    }
    next();
  };
  app.use('/api', requireAuth);

  app.get('/api/health', (req, res) => {
    res.json({
        status: 'ok',
        botReady: client.isReady(),
        botUser: client.user?.tag || null,
        uptime: process.uptime(),
        timestamp: new Date().toISOString()
    });
  });

  app.post('/api/auth/login', (req, res) => {
    const { password } = req.body;
    if (!password) return res.status(400).json({ error: 'Senha obrigatória.' });
    
    if (!dbMemory.adminPassword) {
       // First time setup
       dbMemory.adminPassword = password;
       writeDb(dbMemory);
       return res.json({ success: true, message: 'Senha registrada com sucesso.' });
    } else {
       if (password === dbMemory.adminPassword) {
           return res.json({ success: true, message: 'Acesso liberado.' });
       }
       return res.status(401).json({ error: 'Senha incorreta.' });
    }
  });

  // Configuração da API do Dashboard
  app.get('/api/bot/status', (req, res) => {
    const isOnline = !!client.user;
    res.json({
      isLocked: !!dbMemory.adminPassword,
      online: isOnline,
      botName: isOnline ? client.user?.tag : null,
      clientId: client.user?.id || null,
      guildsCount: isOnline ? client.guilds.cache.size : 0,
      guilds: isOnline ? client.guilds.cache.map(g => ({ id: g.id, name: g.name, icon: g.iconURL() })) : [],
      hasToken: !!process.env.DISCORD_BOT_TOKEN
    });
  });

  app.post('/api/bot/start', async (req, res) => {
    if (client.user) return res.json({ success: true, message: 'Bot já está online' });
    let token = process.env.DISCORD_BOT_TOKEN || dbMemory.botToken;
    if (!token) return res.status(400).json({ error: 'Token não encontrado. Adicione a Secret DISCORD_BOT_TOKEN.' });
    token = token.trim().replace(/^["']|["']$/g, '');
    try {
      dbMemory.botIsStopped = false;
      writeDb(dbMemory);
      await client.login(token);
      
      // Espera até 10 segundos para o status 'Ready' confirmar
      let attempts = 0;
      while (!client.user && attempts < 20) {
         await new Promise(r => setTimeout(r, 500));
         attempts++;
      }

      if (!client.user) {
        throw new Error('O bot não conseguiu ficar online a tempo. Verifique sua internet, Intents ou Token.');
      }
      
      res.json({ success: true, botName: client.user?.tag });
    } catch (err: any) {
      let errorMsg = err.message;
      if (errorMsg.includes('disallowed intents') || errorMsg.includes('Privileged Intents')) {
        errorMsg = 'ERRO DE PRIVILÉGIOS (INTENTS): O Bot não tem permissão para ler mensagens ou acessar membros. Acesse o Discord Developer Portal > Bot > "Privileged Gateway Intents" e ATIVE as 3 opções (Presence, Server Members, Message Content). Em seguida, tente ligar novamente.';
      } else if (errorMsg.includes('An invalid token was provided')) {
        console.error("⚠️ [Atenção] O usuário tentou conectar com um token de bot inválido.");
        errorMsg = 'TOKEN INVÁLIDO! O código que você colocou não é um Token de Bot do Discord válido. Copie novamente o Token na aba "Bot" do Developer Portal (NÃO o Client Secret).';
      } else {
        console.error(err);
      }
      res.status(500).json({ error: errorMsg });
    }
  });

  let isConnectingBot = false;
  app.post('/api/bot/connect', async (req, res) => {
    let { token } = req.body;
    if (!token) return res.status(400).json({ error: 'Token é obrigatório.' });
    if (isConnectingBot) return res.status(400).json({ error: 'Bot já está tentando conectar. Aguarde.' });
    
    // Limpeza de espaços em branco ou aspas acidentais comuns ao copiar
    token = token.trim().replace(/^["']|["']$/g, '');
    
    try {
      isConnectingBot = true;
      console.log(`[Discord] Iniciando tentativa de conexão com novo token...`);
      
      // Sempre destrói o anterior se houver possibilidade de estar vivo ou em limbo
      console.log(`[Discord] Resetando conexão do cliente...`);
      await client.destroy();
      await new Promise(r => setTimeout(r, 1000));

      console.log(`[Discord] Tentando client.login()...`);
      await client.login(token);
      console.log(`[Discord] login() concluído com sucesso.`);
      
      // Update memory immediately so status works
      process.env.DISCORD_BOT_TOKEN = token;
      dbMemory.botToken = token;
      dbMemory.botIsStopped = false;
      writeDb(dbMemory);

      console.log(`[Discord] Aguardando cliente ficar 'Ready'...`);
      let attempts = 0;
      while (!client.user && attempts < 20) {
         await new Promise(r => setTimeout(r, 500));
         attempts++;
      }
      
      if (!client.user) {
         isConnectingBot = false;
         return res.status(500).json({ error: 'O bot conectou mas não ficou Pronto. Verifique se as Intents estão ativadas no Portal do Desenvolvedor.' });
      }

      console.log(`[Discord] Conexão finalizada. Ready: ${client.isReady()}, User: ${client.user.tag}`);
      isConnectingBot = false;
      res.json({ success: true, botName: client.user?.tag || 'Desconhecido' });
    } catch (err: any) {
      isConnectingBot = false;
      let errorMsg = err.message;
      if (errorMsg.includes('disallowed intents') || errorMsg.includes('Privileged Intents')) {
        errorMsg = 'ERRO DE PRIVILÉGIOS (INTENTS): O Bot não tem permissão para ler mensagens ou acessar membros. Acesse o Discord Developer Portal > Bot > "Privileged Gateway Intents" e ATIVE as 3 opções (Presence, Server Members, Message Content). Em seguida, tente ligar novamente.';
      } else if (errorMsg.includes('An invalid token was provided')) {
        console.error("⚠️ [Atenção] O usuário inseriu um token inválido no painel.");
        errorMsg = 'O TOKEN FORNECIDO É INVÁLIDO. Verifique se você copiou o token corretamente do Discord Developer Portal.';
      } else {
        console.error(err);
      }
      res.status(500).json({ error: errorMsg });
    }
  });

  app.post('/api/bot/stop', async (req, res) => {
    if (client.isReady()) {
      client.destroy();
    }
    // Set a flag so it doesn't auto-start on container boot, but keep the token intact
    dbMemory.botIsStopped = true;
    writeDb(dbMemory);
    res.json({ success: true });
  });

  // Helper for logging to discord
  const logToDiscord = async (message: string, specificGuild?: any) => {
    try {
      const guild = specificGuild || client.guilds.cache.first();
      if (!guild) return;

      // Chama o sistema unificado de logs para registrar no dashboard e no canal
      // Como vem do dashboard, passamos o customExecutor
      const cleanMessage = message.replace(/\*\*/g, '').replace(/`/g, '');
      await registerLog(guild, null, 'Painel Web', cleanMessage, 'Administração Dashboard');
    } catch (e) {
      console.error("Erro no logToDiscord:", e);
    }
  };

  app.post('/api/setup', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Nenhum servidor encontrado.' });
      
      await runPWSetup(guild);
      res.json({ success: true });
    } catch (err: any) {
      console.error(err);
      res.status(500).json({ error: err.message || String(err) });
    }
  });

  // Rota de Simulação (Debug/Bypass de Intents)
  app.post('/api/simulate-welcome', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Sem servidor.' });
      
      const config = welcomeConfigs[guild.id] || getDefaultWelcome();
      let welcomeChannel = guild.channels.cache.find(c => c.name.includes('recepção') || c.name.includes('bem-vind'));
      if (!welcomeChannel) {
          welcomeChannel = guild.channels.cache.find(c => c.name.includes('geral') || c.name.includes('general') || c.name.includes('chat'));
      }
      if (!welcomeChannel) {
          welcomeChannel = guild.channels.cache.filter((c: any) => c.isTextBased()).first();
      }
      
      if (welcomeChannel && welcomeChannel.isTextBased()) {
         // Fallback icon in case the bot has no avatar yet
         const defaultIcon = "https://cdn.discordapp.com/embed/avatars/0.png";
         const avatarUrl = client.user?.displayAvatarURL({ size: 1024, extension: 'png', forceStatic: false }) || defaultIcon;
         const parsedDesc = config.text
             .replace(/{user}/g, `<@${client.user?.id}>`)
             .replace(/{memberCount}/g, String(guild.memberCount))
             .replace(/{server}/g, guild.name)
             .split('\n')
             .map((line: string) => line.trim() ? `### ${line.trim()}` : line)
             .join('\n');
         
         const embed = new EmbedBuilder()
            .setColor((config.color as any) || '#4ade80')
            .setTitle(`🎊 BEM-VINDO(A) AO SERVIDOR (TESTE)!`)
            .setDescription(parsedDesc)
            .setThumbnail(avatarUrl)
            .setTimestamp();
         
         const files: any[] = [];
         if (config.logoUrl) {
            if (config.logoUrl.startsWith('data:image/')) {
                 const matches = config.logoUrl.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
                 if (matches && matches.length === 3) {
                     const buffer = Buffer.from(matches[2], 'base64');
                     const extension = matches[1];
                     const attachment = new AttachmentBuilder(buffer, { name: `banner.${extension}` });
                     embed.setImage(`attachment://banner.${extension}`);
                     files.push(attachment);
                 }
            } else if (config.logoUrl.startsWith('http')) {
                 embed.setImage(config.logoUrl);
            }
         }
         await welcomeChannel.send({ content: `(Simulação) Olá <@${client.user?.id}>`, embeds: [embed], files: files.length > 0 ? files : undefined });
         res.json({ success: true, message: 'Mensagem de boas-vindas disparada no discord para teste.'});
      } else {
         res.status(400).json({ error: 'Canal de boas vindas não encontrado no seu servidor.' });
      }
    } catch(err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get('/api/logs', (req, res) => {
    const guild = getGuild(req);
    if (!guild) return res.json([]);
    res.json(dashboardLogs[guild.id] || []);
  });

  app.get('/api/roles', async (req, res) => {
    const guild = getGuild(req);
    if (!guild) return res.json({ roles: [], everyoneId: '' });
    await guild.roles.fetch().catch(()=>{});
    const roles = Array.from(guild.roles.cache.values())
      .filter((r: any) => !r.managed)
      .map(r => ({
        id: r.id, 
        name: r.name, 
        color: r.hexColor, 
        permissions: r.permissions.bitfield.toString(),
        isEveryone: r.id === guild.id,
        editable: r.editable
      }));
    res.json({ roles, everyoneId: guild.id });
  });

  app.post('/api/roles', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      const { name, color, permissions } = req.body;
      const role = await guild.roles.create({
        name: name || 'Novo Cargo',
        color: color || 'Default',
        permissions: permissions ? [BigInt(permissions)] : [],
        reason: 'Dashboard PW Manager'
      });
      await logToDiscord(`🟢 **Dashboard:** Cargo criado \`${role.name}\``, guild);
      res.json({ id: role.id, name: role.name, color: role.hexColor, permissions: role.permissions.bitfield.toString(), isEveryone: false });
    } catch (err: any) {
      if (err.message && err.message.includes('Missing Permissions')) {
         return res.status(500).json({ error: 'Falta de Permissão: Mova o cargo do bot para o topo da lista de cargos nas configurações do Discord!' });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.put('/api/roles/:id', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      await guild.roles.fetch().catch(()=>{});
      const role = guild.roles.cache.get(req.params.id);
      if (!role) return res.status(404).json({ error: 'Cargo não encontrado' });
      const { name, color, permissions } = req.body;
      
      const oldName = role.name;
      
      let perms = role.permissions;
      if (permissions !== undefined) {
         perms = new PermissionsBitField(BigInt(permissions));
      }

      await role.edit({
        name: name || role.name,
        color: color || role.color,
        permissions: perms
      });
      await logToDiscord(`✏️ **Dashboard:** Cargo \`${oldName}\` atualizado (Nome/Cor/Permissão)`, guild);
      res.json({ id: role.id, name: role.name, color: role.hexColor, permissions: role.permissions.bitfield.toString(), isEveryone: role.id === guild.id });
    } catch (err: any) {
      if (err.message && err.message.includes('Missing Permissions')) {
         return res.status(500).json({ error: 'Falta de Permissão: Mova o cargo do bot para o topo da lista de cargos nas configurações do Discord!' });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  // Welcome Config Endpoints
  app.get('/api/welcome', (req, res) => {
    const guild = getGuild(req);
    if (!guild) return res.json(getDefaultWelcome());
    res.json(welcomeConfigs[guild.id] || getDefaultWelcome());
  });

  app.post('/api/welcome/upload', (req, res) => {
    try {
      const { imageBase64, extension } = req.body;
      if (!imageBase64) return res.status(400).json({ error: 'Missing image' });
      
      const mime = extension === 'jpg' || extension === 'jpeg' ? 'jpeg' : 'png';
      const dataUrl = `data:image/${mime};base64,${imageBase64}`;

      res.json({ url: dataUrl });
    } catch (e: any) {
      console.error('File Format Error:', e);
      res.status(500).json({ error: e.message });
    }
  });

  app.post('/api/welcome', (req, res) => {
    const guild = getGuild(req);
    if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
    
    if (!welcomeConfigs[guild.id]) welcomeConfigs[guild.id] = getDefaultWelcome();
    const config = welcomeConfigs[guild.id];

    const { text, logoUrl, color } = req.body;
    if (text !== undefined) config.text = text;
    if (logoUrl !== undefined) config.logoUrl = logoUrl;
    if (color !== undefined) config.color = color;
    
    syncDb();
    
    logToDiscord(`🟢 **Dashboard:** Setup de Boas-Vindas atualizado.`, guild);
    res.json({ success: true, config: config });
  });

  // --- NOVA CENTRAL DE POSTAGEM ---
  app.get('/api/channels', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.json([]);
      await guild.channels.fetch().catch(()=>{});
      const channels = Array.from(guild.channels.cache.values())
        .filter((c: any) => c.isTextBased())
        .map((c: any) => {
          const overwrites = Array.from(c.permissionOverwrites.cache.values()).map((o: any) => ({
            id: o.id,
            type: o.type,
            allow: o.allow.bitfield.toString(),
            deny: o.deny.bitfield.toString()
          }));
          return { id: c.id, name: c.name, parentId: c.parentId, overwrites };
        })
        .sort((a,b) => a.name.localeCompare(b.name));
      res.json(channels);
    } catch(e) { res.json([]); }
  });

  app.put('/api/channels/:id', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      const channel = guild.channels.cache.get(req.params.id);
      if (!channel || !channel.isTextBased()) return res.status(404).json({ error: 'Canal não encontrado' });
      
      const { name, overwrites } = req.body;
      const oldName = channel.name;
      
      if (name && name !== channel.name) {
        await (channel as any).setName(name);
      }
      
      if (overwrites && Array.isArray(overwrites)) {
        const parsedOverwrites = overwrites.map(o => ({
          id: o.id,
          allow: [BigInt(o.allow)],
          deny: [BigInt(o.deny)]
        }));
        await (channel as any).permissionOverwrites.set(parsedOverwrites);
      }
      
      await logToDiscord(`🟡 **Dashboard:** Canal Modificado \`${oldName}\``, guild);
      res.json({ success: true });
    } catch(err: any) {
      if (err.message && err.message.includes('Missing Permissions')) {
         return res.status(500).json({ error: 'O bot não possui a recém-chegada permissão "Administrador" ou não pode gerenciar este canal/cargo devido à hierarquia no Discord!' });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.post('/api/post-message', async (req, res) => {
    try {
      const { channelId, text, imageBase64 } = req.body;
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Nenhum servidor encontrado. O bot está ligado?' });
      
      let channel;
      try {
        channel = await guild.channels.fetch(channelId);
      } catch (e) {
        channel = guild.channels.cache.get(channelId);
      }

      if (!channel || !channel.isTextBased()) {
        console.error(`Canal inválido ou não encontrado: ${channelId}`);
        return res.status(400).json({ error: 'Canal inválido ou não encontrado no servidor' });
      }

      const { title } = req.body;
      const embed = new EmbedBuilder()
        .setColor('#3b82f6')
        .setDescription(text || null)
        .setTimestamp();

      if (title) embed.setTitle(title);

      const payload: any = { embeds: [embed] };
      
      if (imageBase64) {
         try {
            let base64Data = imageBase64;
            let extension = 'png';
            if (imageBase64.includes(';base64,')) {
               const parts = imageBase64.split(';base64,');
               base64Data = parts[1];
               const mime = parts[0].split(':')[1];
               extension = mime.split('/')[1] || 'png';
            }
            const buffer = Buffer.from(base64Data, 'base64');
            const attachment = new AttachmentBuilder(buffer, { name: `postagem.${extension}` });
            embed.setImage(`attachment://postagem.${extension}`);
            payload.files = [attachment];
         } catch (err) {
            console.error('Erro ao processar imagem base64:', err);
            return res.status(400).json({ error: 'Formato de imagem inválido' });
         }
      }

      if (!text && !imageBase64) {
        return res.status(400).json({ error: 'O texto ou a imagem devem ser preenchidos' });
      }

      const sentMessage = await (channel as any).send(payload);
      
      const { isSticky } = req.body;
      if (isSticky) {
          if (!stickyMessages[guild.id]) stickyMessages[guild.id] = {};
          stickyMessages[guild.id][channel.id] = {
              title: title || null,
              content: text || null,
              imageBase64: imageBase64 || null,
              lastMessageId: sentMessage.id
          };
          syncDb();
          await logToDiscord(`📢 **Postagem Fixa:** Mensagem fixa configurada no canal <#${channel.id}>`, guild);
      } else {
          // If we are posting a normal message, but there was a sticky here, maybe remove it?
          // We'll leave it, users can clear it with another button if they want.
          await logToDiscord(`📢 **Postagem Central:** Nova mensagem enviada no canal <#${channel.id}>`, guild);
      }

      res.json({ success: true });
    } catch(e: any) {
      console.error('Erro na Central de Postagem:', e);
      res.status(500).json({ error: e.message || 'Erro interno ao enviar mensagem' });
    }
  });

  app.delete('/api/sticky/:channelId', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Nenhum servidor encontrado.' });
      
      const channelId = req.params.channelId;
      if (stickyMessages[guild.id] && stickyMessages[guild.id][channelId]) {
         const sticky = stickyMessages[guild.id][channelId];
         delete stickyMessages[guild.id][channelId];
         syncDb();
         
         const channel = guild.channels.cache.get(channelId);
         if (channel && channel.isTextBased()) {
             if (sticky.lastMessageId) {
                try {
                   const oldMsg = await (channel as any).messages.fetch(sticky.lastMessageId);
                   if (oldMsg) await oldMsg.delete();
                } catch(e) {}
             }
         }
         await logToDiscord(`📢 **Postagem Fixa:** Mensagem fixa removida do canal <#${channelId}>`, guild);
         res.json({ success: true });
      } else {
         res.status(404).json({ error: 'Nenhuma mensagem fixa encontrada neste canal.' });
      }
    } catch(e: any) {
      res.status(500).json({ error: e.message });
    }
  });

  app.get('/api/sticky-channels', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.json([]);
      const active = stickyMessages[guild.id] ? Object.keys(stickyMessages[guild.id]) : [];
      res.json(active);
    } catch(e) {
      res.json([]);
    }
  });

  app.delete('/api/roles/:id', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      await guild.roles.fetch().catch(()=>{});
      const role = guild.roles.cache.get(req.params.id);
      if (!role) return res.status(404).json({ error: 'Cargo não encontrado' });
      if (role.id === guild.id) return res.status(400).json({ error: 'Não é possível deletar @everyone' });
      const name = role.name;
      await role.delete('Deletado via Dashboard PW Manager');
      await logToDiscord(`🔴 **Dashboard:** Cargo deletado \`${name}\``, guild);
      res.json({ success: true });
    } catch (err: any) {
      if (err.message && err.message.includes('Missing Permissions')) {
         return res.status(500).json({ error: 'Falta de Permissão: Mova o cargo do bot para o topo da lista de cargos nas configurações do Discord!' });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.get('/api/categories', async (req, res) => {
    const guild = getGuild(req);
    if (!guild) return res.json([]);
    await guild.channels.fetch().catch(()=>{});
    const categories = Array.from(guild.channels.cache.values())
      .filter((c: any) => c.type === ChannelType.GuildCategory)
      .map(c => {
        const overwrites = Array.from((c as any).permissionOverwrites.cache.values()).map((o: any) => ({
          id: o.id,
          type: o.type,
          allow: o.allow.bitfield.toString(),
          deny: o.deny.bitfield.toString()
        }));
        return { id: c.id, name: c.name, overwrites };
      });
    res.json(categories);
  });

  app.post('/api/categories', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      const { name, overwrites } = req.body;
      
      const parsedOverwrites = overwrites ? overwrites.map((o: any) => ({
        id: o.id,
        allow: [BigInt(o.allow)],
        deny: [BigInt(o.deny)]
      })) : [];

      const cat = await guild.channels.create({
        name: name || 'NOVA CATEGORIA',
        type: ChannelType.GuildCategory,
        permissionOverwrites: parsedOverwrites
      });
      await logToDiscord(`🟢 **Dashboard:** Categoria criada \`${cat.name}\``);
      
      const newOverwrites = Array.from(cat.permissionOverwrites.cache.values()).map((o: any) => ({
        id: o.id,
        type: o.type,
        allow: o.allow.bitfield.toString(),
        deny: o.deny.bitfield.toString()
      }));
      res.json({ id: cat.id, name: cat.name, overwrites: newOverwrites });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  app.put('/api/categories/:id', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      const cat = guild.channels.cache.get(req.params.id);
      if (!cat || cat.type !== ChannelType.GuildCategory) return res.status(404).json({ error: 'Categoria não encontrada' });
      
      const { name, overwrites } = req.body;
      const oldName = cat.name;
      
      if (name && name !== cat.name) {
        await cat.edit({ name });
      }

      if (overwrites) {
        const parsedOverwrites = overwrites.map((o: any) => ({
          id: o.id,
          allow: [BigInt(o.allow)],
          deny: [BigInt(o.deny)]
        }));
        await (cat as any).permissionOverwrites.set(parsedOverwrites);
      }
      
      await logToDiscord(`✏️ **Dashboard:** Categoria editada \`${cat.name}\``);
      
      const newOverwrites = Array.from((cat as any).permissionOverwrites.cache.values()).map((o: any) => ({
        id: o.id,
        type: o.type,
        allow: o.allow.bitfield.toString(),
        deny: o.deny.bitfield.toString()
      }));

      res.json({ id: cat.id, name: cat.name, overwrites: newOverwrites });
    } catch (err: any) {
      if (err.message && err.message.includes('Missing Permissions')) {
         return res.status(500).json({ error: 'O bot não possui a recém-chegada permissão "Administrador" ou não pode gerenciar este canal/cargo.' });
      }
      res.status(500).json({ error: String(err) });
    }
  });

  app.delete('/api/categories/:id', async (req, res) => {
    try {
      const guild = getGuild(req);
      if (!guild) return res.status(404).json({ error: 'Servidor não encontrado' });
      const cat = guild.channels.cache.get(req.params.id);
      if (!cat) return res.status(404).json({ error: 'Categoria não encontrada' });
      const name = cat.name;
      await cat.delete('Deletado via Dashboard PW Manager');
      await logToDiscord(`🔴 **Dashboard:** Categoria deletada \`${name}\``);
      res.json({ success: true });
    } catch (err) {
      res.status(500).json({ error: String(err) });
    }
  });

  // Middleware Vite para ambiente de desenvolvimento (Frontend)
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Modo de produção: Servir arquivos estáticos do diretório dist/
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Ligar Servidor HTTP
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Dashboard rodando em http://localhost:${PORT}`);
  });

  // Conectar Bot do Discord
  const loginBot = async (token: string) => {
    if (!token || token === 'TOKEN_AQUI' || token.length < 20) {
      console.warn("[Discord] Token ignorado por parecer inválido ou placeholder.");
      return;
    }
    try {
      await client.login(token);
    } catch (err: any) {
      // Se falhar o login inicial (auto-boot), marcamos como parado para não entrar em loop de erro
      dbMemory.botIsStopped = true;
      writeDb(dbMemory);

      console.error("\x1b[31m%s\x1b[0m", "==========================================================================");
      console.error("\x1b[31m%s\x1b[0m", "[Discord] ❌ FALHA CRÍTICA NA CONEXÃO DO BOT");
      
      let errorMsg = err.message;
      if (errorMsg.includes('disallowed intents') || errorMsg.includes('Privileged Intents')) {
        console.error("\x1b[33m%s\x1b[0m", "MOTIVO: INTENÇÕES NÃO AUTORIZADAS (Disallowed Intents)");
        console.error("COMO RESOLVER:");
        console.error("1. Acesse https://discord.com/developers/applications");
        console.error("2. Selecione seu bot -> Aba 'Bot'");
        console.error("3. Ative: Presence Intent, Server Members Intent, Message Content Intent");
        console.error("4. Clique em 'Save Changes' e reinicie o bot.");
      } else if (errorMsg.includes('An invalid token was provided')) {
        console.error("\x1b[33m%s\x1b[0m", "MOTIVO: TOKEN INVÁLIDO");
        console.error("COMO RESOLVER: Verifique se você copiou o token corretamente.");
      } else {
        console.error("[Discord] Erro:", errorMsg);
      }
      console.error("\x1b[31m%s\x1b[0m", "==========================================================================");
    }
  };

  if (dbMemory.botToken || process.env.DISCORD_BOT_TOKEN) {
    let rawToken = dbMemory.botToken || process.env.DISCORD_BOT_TOKEN;
    if (rawToken) {
       rawToken = rawToken.trim().replace(/^["']|["']$/g, '');
       process.env.DISCORD_BOT_TOKEN = rawToken; // Keep in memory for API endpoint checks
       if (!dbMemory.botIsStopped) {
         loginBot(rawToken);
       } else {
         console.warn("[Discord] Bot está 'OFF' manualmente. Clique em Ligar no painel para iniciar.");
       }
    }
  } else {
    console.warn("[Discord] Nenhum Token encontrado na Database local nem no .env.");
  }
}

process.on('uncaughtException', (err) => {
  console.error("Uncaught Exception: ", err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error("Unhandled Rejection: ", reason);
});

startServer();
