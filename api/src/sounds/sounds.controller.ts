import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import {
  CreateSoundDto,
  UpdateSoundDto,
} from './dto/sound.dto.js';
import {
  SOUND_SORTS,
  SoundsService,
  type SoundDto,
  type SoundPage,
  type SoundSort,
  type SoundUsePage,
} from './sounds.service.js';

/** Bornes de la bibliothèque, alignées sur le service. */
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;
/** Plafond de la liste « Tendances » renvoyée d'un coup. */
const TRENDING_LIMIT = 20;
/** Plafond du sélecteur « sons populaires » renvoyé d'un coup. */
const POPULAR_LIMIT = 30;

/**
 * Bibliothèque musicale : consulter, déposer et mettre en favori des pistes,
 * puis retrouver les publications qui les utilisent.
 *
 * Les routes fixes (`trending`, `favorites`, `popular`, `me`) sont déclarées
 * avant `:id`, sinon elles seraient captées comme des identifiants.
 */
@Controller('sounds')
@UseGuards(JwtAuthGuard)
export class SoundsController {
  constructor(private readonly sounds: SoundsService) {}

  @Get()
  async list(
    @CurrentUser() current: JwtPayload,
    @Query('q') q?: string,
    @Query('sort') sort?: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<SoundPage> {
    return this.sounds.list(current.sub, {
      q,
      sort: SOUND_SORTS.includes(sort as SoundSort) ? sort : undefined,
      cursor,
      limit: clampLimit(limit),
    });
  }

  @Get('trending')
  async trending(@CurrentUser() current: JwtPayload): Promise<SoundDto[]> {
    return this.sounds.trending(current.sub, TRENDING_LIMIT);
  }

  @Get('favorites')
  async favorites(@CurrentUser() current: JwtPayload): Promise<SoundDto[]> {
    return this.sounds.favorites(current.sub);
  }

  /** Pistes les plus reprises, pour le sélecteur de création. */
  @Get('popular')
  async popular(@CurrentUser() current: JwtPayload): Promise<SoundDto[]> {
    return this.sounds.popular(current.sub, POPULAR_LIMIT);
  }

  /** Pistes déposées par le lecteur. */
  @Get('me')
  async mine(@CurrentUser() current: JwtPayload): Promise<SoundDto[]> {
    return this.sounds.mine(current.sub);
  }

  /** Dépose une piste : tout compte peut mettre son son à disposition. */
  @Post()
  async create(
    @CurrentUser() current: JwtPayload,
    @Body() body: CreateSoundDto,
  ): Promise<SoundDto> {
    return this.sounds.create(current.sub, body);
  }

  @Get(':id')
  async get(@CurrentUser() current: JwtPayload, @Param('id') id: string): Promise<SoundDto> {
    return this.sounds.get(current.sub, id);
  }

  /** Publications publiques qui utilisent la piste (« X vidéos »). */
  @Get(':id/publications')
  async publications(
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
  ): Promise<SoundUsePage> {
    return this.sounds.publicationsUsing(id, { cursor, limit: clampLimit(limit) });
  }

  @Post(':id/favorite')
  async favorite(
    @CurrentUser() current: JwtPayload,
    @Param('id') id: string,
  ): Promise<{ favorite: boolean; usageCount: number }> {
    return this.sounds.setFavorite(current.sub, id, true);
  }

  @Delete(':id/favorite')
  async unfavorite(
    @CurrentUser() current: JwtPayload,
    @Param('id') id: string,
  ): Promise<{ favorite: boolean; usageCount: number }> {
    return this.sounds.setFavorite(current.sub, id, false);
  }

  @Patch(':id')
  async update(
    @CurrentUser() current: JwtPayload,
    @Param('id') id: string,
    @Body() body: UpdateSoundDto,
  ): Promise<SoundDto> {
    return this.sounds.update(current.sub, id, body);
  }

  @Delete(':id')
  async remove(
    @CurrentUser() current: JwtPayload,
    @Param('id') id: string,
  ): Promise<{ removed: true }> {
    return this.sounds.remove(current.sub, id);
  }
}

/** Taille de page demandée, bornée à ce que le service accepte. */
function clampLimit(raw: string | undefined): number {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_LIMIT;
  }
  return Math.min(Math.floor(parsed), MAX_LIMIT);
}
