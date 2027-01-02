import {EventEmitter} from 'node:events';
export const Events={InteractionCreate:'interactionCreate',MessageCreate:'messageCreate',GuildCreate:'guildCreate',GuildDelete:'guildDelete',GuildAvailable:'guildAvailable',ChannelDelete:'channelDelete',GuildMemberUpdate:'guildMemberUpdate',GuildMemberAdd:'guildMemberAdd',GuildMemberRemove:'guildMemberRemove',GuildAuditLogEntryCreate:'guildAuditLogEntryCreate',VoiceStateUpdate:'voiceStateUpdate',ClientReady:'clientReady',Error:'error'};
export const GatewayIntentBits={Guilds:1,GuildMembers:2,GuildModeration:4,GuildVoiceStates:8,GuildMessages:16};
export const AuditLogEvent={MemberKick:20,MemberBanAdd:22,MemberBanRemove:23,MemberUpdate:24};
export const ChannelType={GuildText:0,GuildAnnouncement:5,GuildCategory:4,GuildForum:15,PublicThread:11};
export const MessageFlags={Ephemeral:64};
export const PermissionFlagsBits=Object.fromEntries(['ManageRoles','Administrator','ManageGuild','ManageChannels','ManageWebhooks','BanMembers','KickMembers','ModerateMembers','ManageMessages','ViewAuditLog','SendMessages','EmbedLinks','ViewChannel','ReadMessageHistory','ManageThreads','SendMessagesInThreads','CreatePublicThreads','CreatePrivateThreads','UseApplicationCommands'].map((x,i)=>[x,1n<<BigInt(i)]));
export class Client extends EventEmitter{
  constructor(){super();globalThis.staffosFakeClient=this;this.guilds={cache:new Map()};this.users={fetch:async()=>({send:async()=>{}})};this.user={id:'999999999999999999',tag:'TestBot'};}
  async login(){return 'test';}
  destroy(){}
}

