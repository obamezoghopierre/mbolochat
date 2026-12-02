import {
  BadRequestException,
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { AdminGuard } from '../moderation/admin.guard.js';
import {
  CreateSoundDto,
  UpdateSoundDto,
} from './dto/sound.dto.js';
import {
  SOUND_SORTS,
  SOUND_USE_SORTS,
  SoundsService,
  type SoundDto,
  type SoundPage,
  type SoundSort,
  type SoundUsePage,
  type SoundUseSort,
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

  /**
   * Publications publiques qui utilisent la piste (« X vidéos »). Deux tris :
   * `trending` (les plus aimées, par défaut) et `recent`.
   */
  @Get(':id/publications')
  async publications(
    @Param('id') id: string,
    @Query('cursor') cursor?: string,
    @Query('sort') sort?: string,
    @Query('limit') limit?: string,
  ): Promise<SoundUsePage> {
    const useSort = SOUND_USE_SORTS.includes(sort as SoundUseSort)
      ? (sort as SoundUseSort)
      : undefined;
    return this.sounds.publicationsUsing(id, { cursor, sort: useSort, limit: clampLimit(limit) });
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

/**
 * Console catalogue : ce que la modération voit et règle, au-delà de ce qu'un
 * créateur peut faire sur sa propre piste.
 *
 * Une piste déposée par un compte reste modérable par son auteur via
 * `PATCH /sounds/:id` ; ici on liste tout (y compris masqué) et on met en avant
 * les pistes de la sélection éditoriale.
 */
@Controller('admin/sounds')
@UseGuards(JwtAuthGuard, AdminGuard)
export class AdminSoundsController {
  constructor(private readonly sounds: SoundsService) {}

  @Get()
  async list(
    @Query('q') q?: string,
    @Query('status') status?: string,
    @Query('cursor') cursor?: string,
    @Query('limit', new DefaultValuePipe(DEFAULT_LIMIT), ParseIntPipe) limit?: number,
  ) {
    if (status && status !== 'published' && status !== 'hidden') {
      throw new BadRequestException('Statut inconnu.');
    }
    return this.sounds.adminList({
      q,
      status: status as 'published' | 'hidden' | undefined,
      cursor,
      limit,
    });
  }

  /** Met en avant une piste (`featuredRank` croissant) ou la retire du rang. */
  @Patch(':id/featured')
  async setFeatured(
    @Param('id') id: string,
    @Body() body: { featuredRank: number | null },
  ) {
    const rank = body?.featuredRank;
    if (rank !== null && (!Number.isInteger(rank) || rank < 0)) {
      throw new BadRequestException('Le rang doit être un entier positif ou nul.');
    }
    return this.sounds.setFeaturedRank(id, rank);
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
