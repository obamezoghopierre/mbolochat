import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { CallsModule } from './calls/calls.module.js';
import { ChatModule } from './chat/chat.module.js';
import { AppThrottlerGuard } from './common/app-throttler.guard.js';
import { ConversationsModule } from './conversations/conversations.module.js';
import { DbModule } from './db/db.module.js';
import { E2eeModule } from './e2ee/e2ee.module.js';
import { FeedModule } from './feed/feed.module.js';
import { FeedbackModule } from './feedback/feedback.module.js';
import { FollowsModule } from './follows/follows.module.js';
import { InvitesModule } from './invites/invites.module.js';
import { MediaModule } from './media/media.module.js';
import { ModerationModule } from './moderation/moderation.module.js';
import { PresenceModule } from './presence/presence.module.js';
import { PublicationsModule } from './publications/publications.module.js';
import { RankingModule } from './ranking/ranking.module.js';
import { SearchModule } from './search/search.module.js';
import { SocialMediaModule } from './social-media/social-media.module.js';
import { SocialNotificationsModule } from './social-notifications/social-notifications.module.js';
import { SoundsModule } from './sounds/sounds.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { UsersModule } from './users/users.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    // Garde-fou général : l'API n'a vocation à être appelée ni par un script de
    // force brute, ni par un client qui recharge sans cesse. Les routes
    // sensibles resserrent ce plafond elles-mêmes.
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: 200,
        // Les suites de tests enchaînent les appels depuis la même adresse ; le
        // garde-fou est vérifié pour de vrai par scripts/security-smoke.mjs, qui
        // tourne contre le serveur tel qu'il est servi.
        skipIf: () => process.env.NODE_ENV === 'test',
      },
    ]),
    DbModule,
    AuthModule,
    UsersModule,
    ConversationsModule,
    E2eeModule,
    FollowsModule,
    FeedModule,
    FeedbackModule,
    InvitesModule,
    UploadsModule,
    MediaModule,
    ModerationModule,
    PresenceModule,
    PublicationsModule,
    SoundsModule,
    RankingModule,
    SocialMediaModule,
    SocialNotificationsModule,
    SearchModule,
    // Bibliothèque musicale : catalogue de pistes et pistes des publications.
    SoundsModule,
    ChatModule,
    CallsModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
})
export class AppModule {}
