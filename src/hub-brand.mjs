import {txt,row} from './ui.mjs';
import {statusPayload,STATUS_TITLE} from './status.mjs';

export const HUB_BRAND_REVISION='2.0.0';
export const HUB_ROLES=[
  {key:'developer',name:'StaffOS Developer',color:0xA78BFA},
  {key:'admin',name:'StaffOS Administrator',color:0xF4BF75},
  {key:'mod',name:'StaffOS Moderator',color:0x75A6F5},
  {key:'support',name:'StaffOS Support',color:0x54C7B5},
  {key:'tester',name:'Beta Tester',color:0xDD93DA}
];
const cat=(key,name,legacy,access,channels)=>({key,name,legacy,access,channels});
const chan=(key,name,legacy,access,topic,slow=0)=>({key,name,legacy,access,topic,slow});
export const HUB_CATEGORIES=[
  cat('welcome','✦  START HERE','START HERE','public',[
    chan('start','👋・welcome','start-here','read','Welcome to the official StaffOS community. Find the invite, quick start, and help here.'),
    chan('rules','📜・rules','rules','read','Community guidelines and responsible support practices.'),
    chan('install','🚀・add-staffos',null,'read','Add StaffOS to your Discord server using the official bot invite.'),
    chan('quickstart','🧭・quick-start',null,'read','Learn the first five steps and the commands you need.')
  ]),
  cat('updates','✦  STAFFOS UPDATES','PRODUCT UPDATES','public',[
    chan('announcements','📢・announcements','announcements','read','Official StaffOS news, product updates, and announcements.'),
    chan('changelog','📝・changelog','changelog','read','Release notes and new features.'),
    chan('status','📡・service-status','status','read','Live service heartbeat, uptime, latency and availability. Refreshes every minute.')
  ]),
  cat('community','✦  COMMUNITY','COMMUNITY','public',[
    chan('general','💬・general','general','public','Meet other server owners and talk about staff management.'),
    chan('suggestions','💡・suggestions','suggestions','public','Suggest thoughtful improvements and describe the problem they solve.',5),
    chan('showcase','✨・showcase',null,'public','Show off your StaffOS setup, workflows, and community achievements.',5),
    chan('beta','🧪・beta-feedback',null,'beta','Private beta feedback for testers and StaffOS staff. No private customer data.',5)
  ]),
  cat('support','✦  SUPPORT CENTER','HELP & SUPPORT','public',[
    chan('help','🙋・get-help','get-help','public','Ask setup and usage questions. Never share tokens, passwords, or private staff information.',5),
    chan('bugs','🐞・bug-reports','bug-reports','public','Report reproducible problems with sanitized error messages and screenshots.',10),
    chan('faq','📚・faq','faq','read','Frequently asked questions and quick solutions.')
  ]),
  cat('staff','✦  STAFF HQ','STAFF ONLY','staff',[
    chan('staffchat','💬・staff-chat','staff-chat','staff','Internal hub staff discussion.'),
    chan('queue','📥・support-queue','support-queue','staff','Internal support triage and handoffs.'),
    chan('modlog','🛡️・moderation-log','moderation-log','staff','Internal moderation records; not an automatic moderation feed.')
  ]),
  cat('development','✦  DEVELOPMENT','DEVELOPMENT','dev',[
    chan('devchat','🛠️・dev-chat','dev-chat','dev','Private engineering discussion.'),
    chan('testing','🔬・release-testing','release-testing','dev','Release candidates, QA checklists, and regression tests.')
  ])
];

export const HUB_FORUMS={
  suggestions:{title:'How to suggest a feature',guidelines:'One idea per post. Include the proposed feature, current problem, and expected benefit. Search for duplicates first.',tags:['Feature idea','Improvement','UI / UX','Integration','Under review','Planned','Released'],layout:1},
  showcase:{title:'Showcase guidelines',guidelines:'Share one setup or workflow per post. Include screenshots if useful, and remove credentials, private staff data and identifying details.',tags:['Staff setup','Workflow','Dashboard','Community','Other'],layout:2},
  bugs:{title:'Bug report guidelines',guidelines:'One bug per post: include StaffOS version, command, reproduction steps, expected and actual behavior, and sanitized errors. Never post tokens or private information.',tags:['Setup','Discord bot','Web dashboard','Permissions','Other','Investigating','Fixed'],layout:1}
};
export const HUB_GUIDE_LEGACY_TITLES={
  start:'Welcome to StaffOS',rules:'Community rules',faq:'StaffOS quick guide',
  bugs:'Report a bug',suggestions:'Suggest an improvement',status:'Service status'
};

const PURPLE=0x8B71D6,TEAL=0x54C7B5,AMBER=0xF4BF75,BLUE=0x75A6F5;
const field=(name,value,inline=false)=>({name,value,inline});
const link=(label,url,emoji)=>({type:2,style:5,label,url,...(emoji?{emoji:{name:emoji}}:{})});
export function botInvite(botId,flags){
  if(!/^\d{16,22}$/.test(botId))throw Error('Bot application ID unavailable.');
  const perms=['ViewChannel','SendMessages','EmbedLinks','ReadMessageHistory','ViewAuditLog','ManageChannels','ManageRoles'].reduce((n,k)=>n|(typeof flags[k]==='bigint'?flags[k]:0n),0n);
  return 'https://discord.com/oauth2/authorize?'+new URLSearchParams({client_id:botId,scope:'bot applications.commands',permissions:String(perms)});
}
export function guidePayloads({guildId,channels,botId,flags,avatar}){
  const ref=k=>'<#'+channels[k]+'>';
  const to=k=>'https://discord.com/channels/'+guildId+'/'+channels[k];
  const go=(label,k,emoji)=>link(label,to(k),emoji);
  const add=()=>link('Add StaffOS',botInvite(botId,flags),'🚀');
  const guide=(title,description,fields=[],buttons=[],accent=PURPLE,thumb=false)=>{
    const p=txt(title,description,fields,buttons.length?[row(...buttons)]:[],accent);
    if(thumb&&typeof avatar==='string'&&avatar.startsWith('https://'))p.embeds[0].thumbnail={url:avatar};
    return p;
  };
  return {
    start:guide('Welcome to StaffOS','Everything you need to build, manage, and grow a better staff team.\n\nMake staff management simple — from the first application to the next promotion.',[
      field('🚀 Get started','Add the bot, run the guided setup and manage your first team.'),
      field('💬 Join the community','Meet other owners, share your setup and help shape future features.'),
      field('🛟 Need assistance?','Our help center is the best place to ask a question or report a bug.')
    ],[add(),go('Quick start','quickstart','🧭'),go('Get help','help','🙋')],PURPLE,true),
    rules:guide('Community guidelines','Help us keep the official StaffOS hub useful, welcoming, and safe.',[
      field('01 • Respect others','No harassment, hate, threats, or discrimination.'),
      field('02 • Keep it relevant','Avoid spam, unsolicited advertisements and unrelated self-promotion.'),
      field('03 • Protect private information','Never post bot tokens, passwords, private staff records or personal information. Sanitize logs and screenshots.'),
      field('04 • Use the right channel','Use '+ref('help')+' for questions, '+ref('bugs')+' for issues, and '+ref('suggestions')+' for ideas.'),
      field('05 • Follow Discord guidelines','Follow Discord’s Terms of Service and Community Guidelines and reasonable staff instructions.')
    ],[go('Continue to setup','quickstart','🧭')]),
    install:guide('Add StaffOS to your server','Your staff operations, all in one Discord bot. Select **Add StaffOS**, choose a server you manage, and review the requested permissions. After installation, the server owner can run `/setup`.',[
      field('Auto Setup','Detect roles and channels. Review suggestions before applying.'),
      field('Staff Control Center','Manage staff, performance, applications and assignments in one place.'),
      field('Web dashboard','Optional Discord sign-in dashboard, enabled by the StaffOS host.'),
      field('Permissions','Keep the bot role above roles it manages; administrator access is not required.')
    ],[add(),go('Read setup guide','quickstart','🧭')],PURPLE,true),
    quickstart:guide('Your first five minutes','Follow these steps in your own Discord server. You don’t need to memorize a long list of commands.',[
      field('1. Add the bot',ref('install')+' → select a server.'),
      field('2. Run `/setup`','Press Auto Setup to scan existing staff roles and channels. Review the displayed matches, confirm them, and select management roles separately. Fill missing settings before launching.'),
      field('3. Choose managers','Only give management access to trusted configured roles. Activate StaffOS and sync your staff.'),
      field('4. Open `/staffos`','Open the home panel. Set a weekly goal, assign a task, or open staff applications.'),
      field('5. Introduce the team','Staff use `/staff`; applicants use `/apply`. Use `/help` to learn features.')
    ],[add(),go('Questions?','faq','📚'),go('Get help','help','🙋')],TEAL),
    announcements:guide('StaffOS announcements','Official product news and important community announcements are posted here. Keep an eye on '+ref('changelog')+' for release details.'),
    changelog:guide('Release notes','Explore improvements as new versions arrive. Release notes are published here by the StaffOS team.',[
      field('What you’ll find','New features, bug fixes, migration notes and instructions for using updates.')
    ],[go('Announcements','announcements','📢')],PURPLE),
    status:statusPayload(null,null,[row(go('Get help','help','🙋'),go('Report an issue','bugs','🐞'))]),
    suggestions:guide('Shape the future of StaffOS','Good ideas start with a real problem. Tell us what you want to improve and why it would help server owners.',[
      field('Suggestion format','**Feature:** What should change?\n**Problem:** What is difficult now?\n**Benefit:** Who would it help?')
    ],[],AMBER),
    showcase:guide('Showcase your StaffOS setup','Share your staff panel, creative workflows, or lessons learned. Screenshots are welcome — remove private staff data and credentials first.',[],[],PURPLE),
    beta:guide('Beta feedback lab','A private space for manually assigned beta testers and the StaffOS team. Share the feature tested, version, what worked and what should change. Use sanitized screenshots and never share customer secrets.',[],[],PURPLE),
    help:guide('StaffOS support desk','Need a hand? Start with the quick setup guide or FAQ. If you still need assistance, describe your question in this channel.',[
      field('Before asking','What are you trying to do? Which command or panel are you using? What happened instead?'),
      field('Protect your server','Do not paste your bot token, credentials, private staff information, or access keys. If sensitive details are involved, request a private escalation.')
    ],[go('Quick start','quickstart','🧭'),go('FAQ','faq','📚'),go('Report a bug','bugs','🐞')],TEAL),
    bugs:guide('Report a bug','Help us reproduce the problem. Include enough detail for the team to understand and investigate.',[
      field('Bug report template','**StaffOS version:**\n**Command or feature:**\n**Steps to reproduce:**\n**Expected result:**\n**Actual result:**\n**Sanitized error/screenshot:**'),
      field('Not sure if it is a bug?','Ask in '+ref('help')+' first. Never post secrets or confidential staff records.')
    ],[go('Get help','help','🙋')],AMBER),
    faq:guide('Frequently asked questions','Quick answers to common StaffOS questions.',[
      field('I just added StaffOS. What now?','The server owner runs `/setup`. Use Auto Setup and review the suggestions.'),
      field('How do I manage my staff?','Open `/staffos` and choose the action you need. Staff members use `/staff`.'),
      field('Why can’t I change a role?','Check configured management access, role hierarchy and bot permissions. Elevated roles must be assigned manually.'),
      field('How do I enable a feature?','The server owner can adjust modules in Settings. Enable only the tools your team needs.'),
      field('Where is the web dashboard?','It appears in `/staffos` if the bot host has enabled the optional web dashboard.')
    ],[go('Quick start','quickstart','🧭'),go('Get help','help','🙋')],TEAL)
  };
}
