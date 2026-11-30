import {
  Body,
  BadRequestException,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { createWriteStream, existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { CurrentUser } from '../auth/current-user.decorator.js';
import { JwtAuthGuard } from '../auth/jwt-auth.guard.js';
import type { JwtPayload } from '../auth/jwt-payload.js';
import { detectImageKind, isStrictBase64 } from '../common/image-signature.js';
import { RegisterPushTokenDto, RemovePushTokenDto } from './dto/push-token.dto.js';
import { UpdateMeDto } from './dto/update-me.dto.js';
import { UsersService, toPublicUser, type SettingsPatch } from './users.service.js';
import type { Request } from 'express';

/** Plafond de l'image décodée de l'avatar (aligné sur la photo de groupe). */
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
/**
 * Plafond de la photo de couverture : un bandeau affiché sur toute la largeur
 * de l'écran porte deux fois plus de détail qu'un avatar carré.
 */
const MAX_COVER_BYTES = 4 * 1024 * 1024;
/** Extensions écrites par les téléversements d'image d'un compte. */
const STORED_EXTENSIONS = ['png', 'jpg', 'webp'];
/** Suffixe du fichier de couverture, à côté de celui de l'avatar. */
const COVER_SUFFIX = '-cover';

@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  async me(@CurrentUser() current: JwtPayload) {
    const user = await this.usersService.getByIdOrThrow(current.sub);
    return toPublicUser(user);
  }

  @Patch('me')
  async updateMe(@CurrentUser() current: JwtPayload, @Body() body: UpdateMeDto) {
    const incoming = (body ?? {}) as Record<string, unknown>;
    for (const forbidden of ['city', 'country', 'birthday', 'cityUpdatedAt']) {
      if (incoming[forbidden] !== undefined) {
        throw new BadRequestException(
          'La ville et la date de naissance ne peuvent pas être modifiées ici.',
        );
      }
    }
    const user = await this.usersService.updateProfile(current.sub, {
      displayName: body?.displayName,
      bio: body?.bio?.trim() ? body.bio.trim() : body?.bio === '' ? null : undefined,
      pronouns: body?.pronouns?.trim() ? body.pronouns.trim() : body?.pronouns === '' ? null : undefined,
      work: body?.work?.trim() ? body.work.trim() : body?.work === '' ? null : undefined,
      education: body?.education?.trim() ? body.education.trim() : body?.education === '' ? null : undefined,
      relationship: body?.relationship?.trim()
        ? body.relationship.trim()
        : body?.relationship === ''
          ? null
          : undefined,
      website: body?.website?.trim() ? body.website.trim() : body?.website === '' ? null : undefined,
      notificationsEnabled: body?.notificationsEnabled,
      notificationSound: body?.notificationSound,
      notificationPreview: body?.notificationPreview,
    });
    return toPublicUser(user);
  }

  /** Réglages de confidentialité, notifications et heures calmes du compte. */
  @Get('me/settings')
  async settings(@CurrentUser() current: JwtPayload) {
    return this.usersService.getSettings(current.sub);
  }

  @Patch('me/settings')
  async updateSettings(@CurrentUser() current: JwtPayload, @Body() body: SettingsPatch) {
    return this.usersService.updateSettings(current.sub, body ?? {});
  }

  /**
   * Géocodage inverse pour taguer un lieu (publication, story…) : renvoie le
   * nom de ville/pays sans jamais exposer ni conserver les coordonnées fines.
   */
  @Get('geo/reverse')
  async reverseGeo(@Query('latitude') latitude?: string, @Query('longitude') longitude?: string) {
    return this.usersService.reversePlace(Number(latitude), Number(longitude));
  }

  /** Suggestions de villes pour l'autocomplétion du lieu d'un post. */
  @Get('geo/search')
  async searchPlaces(@Query('q') query?: string) {
    return this.usersService.searchPlaces(query ?? '');
  }

  /**
   * Position approximative envoyée par l'appareil : le serveur géocode et
   * décide seul de la ville. Les coordonnées ne sont jamais conservées.
   */
  @Post('me/location')
  async updateLocation(
    @CurrentUser() current: JwtPayload,
    @Body() body: { latitude?: number; longitude?: number; mocked?: boolean },
  ) {
    return this.usersService.updateLocation(
      current.sub,
      Number(body?.latitude),
      Number(body?.longitude),
      body?.mocked === true,
    );
  }

  /** Renseigne la date de naissance une seule fois (comptes existants). */
  @Post('me/birthdate')
  async setBirthdate(
    @CurrentUser() current: JwtPayload,
    @Body() body: { birthday?: string },
  ) {
    return this.usersService.setBirthdate(current.sub, body?.birthday);
  }

  /** Enregistre la photo de profil (carré, 2 Mo décodés au maximum). */
  @Post('me/avatar')
  async uploadAvatar(@CurrentUser() current: JwtPayload, @Req() req: Request) {
    const url = await this.receiveImage(req, {
      userId: current.sub,
      suffix: '',
      maxBytes: MAX_IMAGE_BYTES,
    });
    const user = await this.usersService.updateProfile(current.sub, { avatarUrl: url });
    return toPublicUser(user);
  }

  /** Retire la photo de profil et efface les fichiers d'avatar de ce compte. */
  @Delete('me/avatar')
  async deleteAvatar(@CurrentUser() current: JwtPayload) {
    removeStoredImages(current.sub, '');
    const user = await this.usersService.updateProfile(current.sub, { avatarUrl: null });
    return toPublicUser(user);
  }

  /** Enregistre la photo de couverture (bandeau large, 4 Mo décodés au maximum). */
  @Post('me/cover')
  async uploadCover(@CurrentUser() current: JwtPayload, @Req() req: Request) {
    const url = await this.receiveImage(req, {
      userId: current.sub,
      suffix: COVER_SUFFIX,
      maxBytes: MAX_COVER_BYTES,
    });
    const user = await this.usersService.updateProfile(current.sub, { coverUrl: url });
    return toPublicUser(user);
  }

  /** Retire la photo de couverture et efface son fichier. */
  @Delete('me/cover')
  async deleteCover(@CurrentUser() current: JwtPayload) {
    removeStoredImages(current.sub, COVER_SUFFIX);
    const user = await this.usersService.updateProfile(current.sub, { coverUrl: null });
    return toPublicUser(user);
  }

  /**
   * Valide l'image base64 reçue, l'écrit sous `<id><suffixe>.<ext>` et renvoie
   * l'URL stockée. Le plafond est contrôlé avant le décodage : la chaîne base64
   * ne doit pas dépasser ce que le plafond exige, sinon elle est rejetée sans
   * allocation proportionnelle.
   */
  private async receiveImage(
    req: Request,
    options: { userId: string; suffix: string; maxBytes: number },
  ): Promise<string> {
    const { userId, suffix, maxBytes } = options;
    const tooLarge = `Image too large (max ${Math.round(maxBytes / (1024 * 1024))}MB)`;
    const body = req.body as { data?: string; mimeType?: string } | undefined;
    if (!body?.data) {
      throw new BadRequestException('Missing image data');
    }
    if (body.data.length > Math.ceil(maxBytes / 3) * 4 + 4) {
      throw new BadRequestException(tooLarge);
    }
    if (!isStrictBase64(body.data)) {
      throw new BadRequestException('Image invalide (base64)');
    }
    const buffer = Buffer.from(body.data, 'base64');
    if (buffer.length === 0) {
      throw new BadRequestException('Image vide');
    }
    if (buffer.length > maxBytes) {
      throw new BadRequestException(tooLarge);
    }
    // L'extension vient de la signature binaire, jamais du MIME déclaré :
    // un SVG déguisé en JPEG est refusé ici.
    const detected = detectImageKind(buffer);
    if (!detected) {
      throw new BadRequestException('Format d’image non pris en charge (JPEG, PNG ou WebP attendu)');
    }
    const ext = detected.extension;
    const dir = join(process.cwd(), 'uploads');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const filename = storedName(userId, suffix, ext);
    const filepath = join(dir, filename);
    // Un changement d'extension laisserait l'ancien fichier orphelin et servi.
    removeStoredImages(userId, suffix, ext);
    // Écriture attendue : l'URL publiée ne doit jamais pointer vers un
    // fichier en cours d'écriture (comme la photo de groupe).
    await new Promise<void>((resolve, reject) => {
      const stream = createWriteStream(filepath);
      stream.on('error', reject);
      stream.on('finish', () => resolve());
      stream.end(buffer);
    });
    return `/uploads/${filename}?v=${Date.now()}`;
  }

  /**
   * Photo de couverture du profil (style Facebook). Même pipeline que
   * l'avatar : signature vérifiée, écriture atomique, nom dédié
   * `<userId>-cover.<ext>` pour ne pas entrer en conflit avec l'avatar.
   */
  @Post('me/cover')
  async uploadCover(@CurrentUser() current: JwtPayload, @Req() req: Request) {
    const body = req.body as { data?: string; mimeType?: string } | undefined;
    if (!body?.data) {
      throw new BadRequestException('Missing image data');
    }
    if (body.data.length > MAX_BASE64_CHARS) {
      throw new BadRequestException('Image too large (max 2MB)');
    }
    if (!isStrictBase64(body.data)) {
      throw new BadRequestException('Image invalide (base64)');
    }
    const buffer = Buffer.from(body.data, 'base64');
    if (buffer.length === 0) {
      throw new BadRequestException('Image vide');
    }
    if (buffer.length > MAX_IMAGE_BYTES) {
      throw new BadRequestException('Image too large (max 2MB)');
    }
    const detected = detectImageKind(buffer);
    if (!detected) {
      throw new BadRequestException('Format d’image non pris en charge (JPEG, PNG ou WebP attendu)');
    }
    const ext = detected.extension;
    const dir = join(process.cwd(), 'uploads');
    if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
    const filename = `${current.sub}-cover.${ext}`;
    const filepath = join(dir, filename);
    for (const oldExt of ['png', 'jpg', 'webp']) {
      if (oldExt !== ext) rmSync(join(dir, `${current.sub}-cover.${oldExt}`), { force: true });
    }
    await new Promise<void>((resolve, reject) => {
      const stream = createWriteStream(filepath);
      stream.on('error', reject);
      stream.on('finish', () => resolve());
      stream.end(buffer);
    });
    const url = `/uploads/${filename}?v=${Date.now()}`;
    const user = await this.usersService.updateProfile(current.sub, { coverUrl: url });
    return toPublicUser(user);
  }

  /** Retire la photo de couverture et efface ses fichiers. */
  @Delete('me/cover')
  async deleteCover(@CurrentUser() current: JwtPayload) {
    const dir = join(process.cwd(), 'uploads');
    for (const ext of ['png', 'jpg', 'webp']) {
      rmSync(join(dir, `${current.sub}-cover.${ext}`), { force: true });
    }
    const user = await this.usersService.updateProfile(current.sub, { coverUrl: null });
    return toPublicUser(user);
  }

  /** Enregistre le jeton push de l'appareil pour les notifications. */
  @Post('me/push-token')
  async registerPushToken(
    @CurrentUser() current: JwtPayload,
    @Body() body: RegisterPushTokenDto,
  ) {
    const token = body?.token?.trim();
    if (!token) {
      throw new BadRequestException('Missing push token');
    }
    await this.usersService.registerPushToken(
      current.sub,
      token,
      body?.platform ?? 'android',
      body?.apiBaseUrl,
      current.deviceId,
    );
    return { registered: true };
  }

  @Delete('me/push-token')
  async removePushToken(@CurrentUser() current: JwtPayload, @Body() body: RemovePushTokenDto) {
    const token = body?.token?.trim();
    if (token) {
      await this.usersService.removePushToken(current.sub, token);
    }
    return { registered: false };
  }

  @Get('search')
  async search(@CurrentUser() current: JwtPayload, @Query('q') query?: string) {
    if (!query || query.trim().length === 0) {
      return [];
    }
    return this.usersService.search(query, current.sub);
  }

  /** Suggestions de contacts : récents puis alphabétique, hors blocages. */
  @Get('suggestions')
  async suggestions(
    @CurrentUser() current: JwtPayload,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.usersService.suggestions(current.sub, limit);
  }

  /** Comptes bloqués par l'utilisateur courant. */
  @Get('blocked')
  async blocked(@CurrentUser() current: JwtPayload) {
    return this.usersService.listBlocked(current.sub);
  }

  @Post(':id/block')
  async block(@CurrentUser() current: JwtPayload, @Param('id') id: string) {
    await this.usersService.block(current.sub, id);
    return { blocked: true };
  }

  @Delete(':id/block')
  async unblock(@CurrentUser() current: JwtPayload, @Param('id') id: string) {
    await this.usersService.unblock(current.sub, id);
    return { blocked: false };
  }

  /** Profil public par nom d'utilisateur, pour ouvrir une `@mention`. */
  @Get('by-username/:username')
  async profileByUsername(
    @CurrentUser() current: JwtPayload,
    @Param('username') username: string,
  ) {
    return this.usersService.getProfileByUsername(username, current.sub);
  }

  /**
   * Profil public d'un utilisateur (statistiques, hors données sensibles).
   * Déclaré après « search » et « blocked » pour ne pas capter ces routes.
   */
  @Get(':id')
  async profile(@CurrentUser() current: JwtPayload, @Param('id') id: string) {
    return this.usersService.getProfile(id, current.sub);
  }
}

/** Nom du fichier stocké d'une image de profil : `<id><suffixe>.<ext>`. */
function storedName(userId: string, suffix: string, ext: string): string {
  return `${userId}${suffix}.${ext}`;
}

/**
 * Efface les fichiers d'une même image de profil, toutes extensions confondues :
 * sans cela, un ancien envoi en PNG resterait sur le disque et continuerait
 * d'être servi sous son ancienne URL signée.
 */
function removeStoredImages(userId: string, suffix: string, keepExt?: string): void {
  const dir = join(process.cwd(), 'uploads');
  for (const ext of STORED_EXTENSIONS) {
    if (ext === keepExt) {
      continue;
    }
    rmSync(join(dir, storedName(userId, suffix, ext)), { force: true });
  }
}
