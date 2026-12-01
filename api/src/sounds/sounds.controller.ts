import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';

import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { SoundsService } from './sounds.service.js';

/**
 * Bibliothèque de sons : lecture d'un son, mes sons, sons populaires.
 * La création est automatique à la publication d'une vidéo (voir
 * `PublicationsService.create`) et la reprise passe par `soundId` dans le
 * DTO de création — un client ne modifie jamais `usageCount`.
 */
@Controller('sounds')
@UseGuards(JwtAuthGuard)
export class SoundsController {
  constructor(private readonly sounds: SoundsService) {}

  /** Sons populaires pour le sélecteur de création. */
  @Get('popular')
  popular(@Query('limit') limit?: string) {
    const parsed = Number.parseInt(limit ?? '', 10);
    return this.sounds.popular(Number.isFinite(parsed) ? parsed : 30);
  }

  /** Sons créés par le lecteur. */
  @Get('me')
  mine(@CurrentUser() current: JwtPayload) {
    return this.sounds.listMine(current.sub);
  }

  /** Un son et son auteur. */
  @Get(':id')
  one(@Param('id') id: string) {
    return this.sounds.get(id);
  }
}
