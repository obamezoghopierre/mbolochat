import {
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';

import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { FEED_DEFAULT_LIMIT, FEED_FORMATS, FEED_TABS, FeedService, type FeedTab } from './feed.service.js';

@Controller('feed')
@UseGuards(JwtAuthGuard)
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  // Le fil est appelé à chaque swipe de page : plafond large mais borné, pour
  // qu'un script ne puisse pas aspirer tout le catalogue.
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async list(
    @CurrentUser() current: JwtPayload,
    @Query('tab') tab: string | undefined,
    @Query('limit', new DefaultValuePipe(FEED_DEFAULT_LIMIT), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
    @Query('format') format?: string,
  ) {
    const selected = (tab ?? 'for-you') as FeedTab;
    if (!FEED_TABS.includes(selected)) {
      throw new BadRequestException('Onglet inconnu.');
    }
    // Filtre de format facultatif : `?format=video` sert le pager plein écran.
    if (format !== undefined && !(FEED_FORMATS as readonly string[]).includes(format)) {
      throw new BadRequestException('Format inconnu.');
    }
    return this.feed.list(
      current.sub,
      selected,
      limit,
      cursor,
      format as (typeof FEED_FORMATS)[number] | undefined,
    );
  }

  /**
   * Publications créées après `since`, pour la pastille « Nouvelles
   * publications ». Endpoint léger dédié : le client le sonde régulièrement,
   * reconstruire une session de fil à chaque fois serait trop coûteux.
   */
  @Get('fresh')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async fresh(
    @CurrentUser() current: JwtPayload,
    @Query('tab') tab: string | undefined,
    @Query('since') since: string,
    @Query('format') format?: string,
  ) {
    const selected = (tab ?? 'for-you') as FeedTab;
    if (!FEED_TABS.includes(selected)) {
      throw new BadRequestException('Onglet inconnu.');
    }
    if (format !== undefined && !(FEED_FORMATS as readonly string[]).includes(format)) {
      throw new BadRequestException('Format inconnu.');
    }
    const sinceDate = since ? new Date(since) : null;
    if (!sinceDate || Number.isNaN(sinceDate.getTime())) {
      throw new BadRequestException('Paramètre since invalide.');
    }
    return this.feed.listFresh(
      current.sub,
      selected,
      sinceDate,
      format as (typeof FEED_FORMATS)[number] | undefined,
    );
  }

  /** « Suggestions pour toi » : comptes à suivre (amis d'amis, populaires). */
  @Get('suggested-accounts')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async suggested(
    @CurrentUser() current: JwtPayload,
    @Query('limit', new DefaultValuePipe(12), ParseIntPipe) limit: number,
  ) {
    return this.feed.suggestedAccounts(current.sub, limit);
  }

  /** « Ne plus suggérer » : le compte est exclu des prochaines suggestions. */
  @Post('suggested-accounts/:accountId/dismiss')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async dismissSuggested(
    @CurrentUser() current: JwtPayload,
    @Param('accountId') accountId: string,
  ) {
    await this.feed.dismissSuggestedAccount(current.sub, accountId);
    return { ok: true };
  }

  /** Publications d'un compte (grille du profil, épinglées d'abord). */
  @Get('authored/:userId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async authored(
    @CurrentUser() current: JwtPayload,
    @Param('userId') userId: string,
    @Query('limit', new DefaultValuePipe(FEED_DEFAULT_LIMIT), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
    @Query('media') media?: string,
  ) {
    const kind = media === 'video' || media === 'image' ? media : undefined;
    return this.feed.listAuthored(userId, current.sub, limit, cursor, kind);
  }

  /** Publications aimées par le spectateur (onglet « Aimé » de sa grille). */
  @Get('liked')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async liked(
    @CurrentUser() current: JwtPayload,
    @Query('limit', new DefaultValuePipe(FEED_DEFAULT_LIMIT), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
  ) {
    return this.feed.listLiked(current.sub, limit, cursor);
  }

  /** Republications d'un compte, pour sa grille de profil. */
  @Get('reposts/:userId')
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async reposts(
    @CurrentUser() current: JwtPayload,
    @Param('userId') userId: string,
    @Query('limit', new DefaultValuePipe(FEED_DEFAULT_LIMIT), ParseIntPipe) limit: number,
    @Query('cursor') cursor?: string,
  ) {
    return this.feed.listReposts(userId, current.sub, limit, cursor);
  }
}
