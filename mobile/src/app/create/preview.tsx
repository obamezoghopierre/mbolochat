import { Image } from 'expo-image';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useVideoPlayer, VideoView } from 'expo-video';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { ArrowLeft, Music2, X } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LocationField } from '@/features/social/create/location-field';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ThemedText } from '@/components/themed-text';
import { FeedSurface, MediaSurface, Radii, Spacing, Type } from '@/constants/theme';
import { MediaAdjustmentsOverlay } from '@/features/media/media-adjustments-overlay';
import { MediaFilterOverlay } from '@/features/media/media-filter';
import { MediaTextOverlay } from '@/features/media/media-text-overlay';
import { formatSoundTime, SoundTrimSheet } from '@/features/sound/sound-trim-sheet';
import { CroppedImage } from '@/features/social/create/cropped-media';
import { TextCarouselSlide } from '@/features/social/feed/pager/text-carousel-slide';
import { TEXT_CARD_ASPECT } from '@/features/social/create/text-card';
import { mediaAspect } from '@/features/social/create/edit-crop';
import { FilterStrip } from '@/features/social/create/filter-strip';
import { MediaFrame } from '@/features/social/create/media-frame';
import { fr } from '@/i18n/fr';
import { api, type PublicationMediaEdit, type PublicationMediaSlide } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { newClientId } from '@/lib/client-id';
import { consumePendingCreation, type PendingCreation, type SlideRef } from '@/lib/pending-creation';
import { takePendingSound } from '@/lib/pending-sound';
import type { SocialVisibility, Sound, MediaAdjustments } from '@/lib/types';
import {
  insertOwnPublication,
  invalidateFeedCache,
} from '@/features/social/feed/use-feed';
import { markSocialChanged } from '@/lib/social-refresh';
import { resolveMediaUrl } from '@/lib/media-url';
import { playSoundContinuously, stopSoundPreview } from '@/lib/sound-preview';

/**
 * Dernière étape du flux « Créer » : aperçu des médias choisis (caméra ou
 * galerie), filtre, légende et audience, puis publication.
 *
 * La publication exige des assets `ready` : l'upload (ticket → PUT présigné
 * → confirmation) est suivi d'une attente du traitement serveur (variantes,
 * poster, transcodage) avant l'appel `createPublication`.
 */

const VISIBILITIES: readonly SocialVisibility[] = ['public', 'followers', 'private'];
const VISIBILITY_LABELS: Record<SocialVisibility, string> = {
  public: 'Public',
  followers: 'Abonnés',
  private: 'Privé',
};
/** Au-delà, on abandonne l'attente : le worker peut être long sur une vidéo. */
const READY_TIMEOUT_MS = 180_000;
const READY_POLL_MS = 2_500;
const CAPTION_MAX = 2200;
/** Ratios du fil (carte photo) : 4:5 portrait à 1.91:1 paysage. */
const FEED_MIN_ASPECT = 4 / 5;
const FEED_MAX_ASPECT = 1.91;

export default function CreatePreviewScreen() {
  const { token } = useAuth();
  const insets = useSafeAreaInsets();

  // Consommé une seule fois : un retour sur cet écran sans média repart.
  const [creation] = useState<PendingCreation | null>(() => consumePendingCreation());
  const assets = useMemo(() => creation?.assets ?? [], [creation]);
  /** Composition des médias réglée dans l'éditeur (cadrage, rotation, alt). */
  const mediaEdits = useMemo(() => creation?.mediaEdits, [creation]);
  const [filter, setFilter] = useState<string | null>(creation?.filter ?? null);
  const [filterIntensity, setFilterIntensity] = useState(
    creation?.filterIntensity ?? 100,
  );
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  /**
   * Piste choisie dans la bibliothèque musicale. L'écran de bibliothèque est
   * une route : elle dépose la piste choisie, on la reprend au retour.
   */
  const [sound, setSound] = useState<Sound | null>(null);
  /** Point de départ de l'extrait dans la piste, en millisecondes. */
  const [soundStartMs, setSoundStartMs] = useState(0);
  const [trimOpen, setTrimOpen] = useState(false);
  useFocusEffect(
    useCallback(() => {
      const picked = takePendingSound();
      if (picked) {
        setSound(picked);
        setSoundStartMs(0);
      }
    }, []),
  );
  // Paramètres avancés, comme Instagram.
  const [commentsDisabled, setCommentsDisabled] = useState(false);
  const [hideLikeCount, setHideLikeCount] = useState(false);
  const [visibility, setVisibility] = useState<SocialVisibility>('public');
  const [publishing, setPublishing] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const clientId = useRef(newClientId());

  useEffect(() => {
    if (!creation) {
      router.back();
    }
  }, [creation]);

  /**
   * Ordre réel des diapositives (médias + cartes texte) : `slides` de la
   * création quand le carrousel en contient, sinon les médias dans l'ordre.
   * Partagé par l'aperçu et par `publish`.
   */
  const slideRefs = useMemo<SlideRef[]>(
    () =>
      creation?.slides ??
      assets.map((asset) => ({ kind: 'media' as const, uri: asset.uri })),
    [creation, assets],
  );
  const singleVideo =
    assets.length === 1 &&
    assets[0].kind === 'video' &&
    slideRefs.every((ref) => ref.kind !== 'text')
      ? assets[0]
      : null;
  // Carrousel dans l'ordre de `slideRefs` : une entrée par diapositive, média
  // résolu ou carte texte. Une seule vidéo lue à la fois : celle de la page
  // visible, les autres en vignette.
  const slides = useMemo(
    () =>
      slideRefs
        .map((ref) =>
          ref.kind === 'text'
            ? { kind: 'text' as const, id: ref.id, textSlide: ref.content }
            : (() => {
                const asset = assets.find((entry) => entry.uri === ref.uri);
                return asset ? { kind: 'asset' as const, asset } : null;
              })(),
        )
        .filter((slide): slide is NonNullable<typeof slide> => slide !== null),
    [slideRefs, assets],
  );
  /**
   * Composition de chaque média, retrouvée par son URI. `mediaEdits` est
   * aligné sur `assets` (pas sur `slides`, qui est dans l'ordre d'affichage) : la carte
   * évite un décalage quand un média non affichable précède une photo.
   */
  const editsByUri = useMemo(() => {
    const map = new Map<string, PublicationMediaEdit>();
    assets.forEach((asset, index) => {
      const edit = mediaEdits?.[index];
      if (edit) {
        map.set(asset.uri, edit);
      }
    });
    return map;
  }, [assets, mediaEdits]);
  const singleEdit = singleVideo ? editsByUri.get(singleVideo.uri) : undefined;
  const [slideIndex, setSlideIndex] = useState(0);
  /**
   * Une piste ne s'attache qu'à une vidéo : une photo n'a pas d'audio, et le
   * serveur ignore `soundId` sans média vidéo. Proposer la ligne sur un post
   * photo promettrait un effet que la publication ne produit pas.
   */
  const canPickSound = assets.some((asset) => asset.kind === 'video');
  // Zone d'aperçu mesurée : le cadre du fil s'y inscrit sans déborder.
  const [area, setArea] = useState({ width: 0, height: 0 });
  const frame = useMemo(() => {
    const first = slides[0];
    // Une carte texte n'a pas de dimensions source : son ratio est la carte
    // 4:5 du fil, comme `TextCarouselSlide`.
    const firstEdit =
      first?.kind === 'asset' ? editsByUri.get(first.asset.uri) : undefined;
    // Le cadre suit le ratio **composé** du premier média (rotation puis
    // cadrage), borné comme Instagram : un carré recadré reste carré.
    const composed =
      first?.kind === 'asset'
        ? mediaAspect(
            firstEdit?.crop ?? null,
            firstEdit?.rotation ?? 0,
            first.asset.width ?? 0,
            first.asset.height ?? 0,
          )
        : first?.kind === 'text'
          ? TEXT_CARD_ASPECT
          : null;
    const raw = composed ?? FEED_MIN_ASPECT;
    const aspect = Math.min(FEED_MAX_ASPECT, Math.max(FEED_MIN_ASPECT, raw));
    if (area.width <= 0 || area.height <= 0) {
      return { width: 0, height: 0 };
    }
    const height = Math.min(area.height, area.width / aspect);
    return { width: Math.round(height * aspect), height: Math.round(height) };
  }, [area, editsByUri, slides]);

  const waitUntilReady = useCallback(
    async (assetId: string): Promise<void> => {
      const deadline = Date.now() + READY_TIMEOUT_MS;
      for (;;) {
        const asset = await api.socialMediaAsset(token!, assetId);
        if (asset.status === 'ready') {
          return;
        }
        if (asset.status === 'failed' || asset.status === 'deleted') {
          throw new Error('processing');
        }
        if (Date.now() > deadline) {
          throw new Error('timeout');
        }
        await new Promise((resolve) => setTimeout(resolve, READY_POLL_MS));
      }
    },
    [token],
  );

  const publish = useCallback(async () => {
    if (!token || publishing || assets.length === 0) {
      return;
    }
    setPublishing(true);
    setError(null);
    try {
      // `slideRefs` (déclaré plus haut) porte l'ordre réel : médias et cartes
      // texte. `hasTextSlides` choisit le protocole `mediaSlides` ou le
      // `assetIds`/`mediaEdits` historique.
      const hasTextSlides = slideRefs.some((slide) => slide.kind === 'text');
      const totalMediaSlides = slideRefs.filter((slide) => slide.kind === 'media').length;
      const mediaSlides: PublicationMediaSlide[] = [];
      const uploadedAssetIds: string[] = [];
      let uploadedCount = 0;
      for (const slide of slideRefs) {
        if (slide.kind === 'text') {
          mediaSlides.push({ slideKind: 'text', textSlide: slide.content });
          continue;
        }
        const asset = assets.find((entry) => entry.uri === slide.uri);
        if (!asset) {
          continue;
        }
        uploadedCount += 1;
        setProgress(fr.social.createUploading(uploadedCount, totalMediaSlides));
        const uploaded = await api.uploadSocialMedia(token, {
          uri: asset.uri,
          kind: asset.kind as 'image' | 'video',
          mime: asset.mime,
          durationMs: asset.durationMs,
          sizeBytes: asset.size ?? undefined,
        });
        setProgress(fr.social.createProcessing(uploadedCount, totalMediaSlides));
        await waitUntilReady(uploaded.id);
        uploadedAssetIds.push(uploaded.id);
        const edit = editsByUri.get(asset.uri);
        mediaSlides.push({
          slideKind: 'media',
          assetId: uploaded.id,
          ...(edit ?? {}),
        });
      }
      setProgress(fr.social.createPublishing);
      const created = await api.createPublication(token, {
        clientId: clientId.current,
        caption: caption.trim() || undefined,
        // Protocole `mediaSlides` seulement s'il y a une carte texte ; sinon
        // `assetIds`/`mediaEdits`, alignés sur les uploads comme avant.
        ...(hasTextSlides
          ? { mediaSlides }
          : {
              assetIds: uploadedAssetIds,
              ...(mediaEdits && mediaEdits.length > 0 ? { mediaEdits } : {}),
            }),
        visibility,
        mediaFilter: filter ?? undefined,
        // Intensité du filtre : sans filtre, elle n'a pas d'objet et le serveur
        // la remet à 100 de toute façon.
        ...(filter ? { mediaFilterIntensity: filterIntensity } : {}),
        ...(sound
          ? { soundId: sound.id, soundStartMs }
          : {}),
        ...(location.trim() ? { location: location.trim() } : {}),
        ...(commentsDisabled ? { commentsDisabled: true } : {}),
        ...(hideLikeCount ? { hideLikeCount: true } : {}),
      });
      invalidateFeedCache(token);
      // Instagram montre d'abord la publication fraîche dans « Abonnements » (cf. insertOwnPublication).
      insertOwnPublication(created, token);
      markSocialChanged();
      setProgress(null);
      // Retour au fil : la pile de création est remplacée par le résultat.
      router.dismissTo('/');
    } catch (error) {
      console.error('[create:preview] publication échouée', error);
      setPublishing(false);
      setProgress(null);
      setError(fr.social.createPublishError);
    }
  }, [assets, caption, commentsDisabled, editsByUri, filter, filterIntensity, hideLikeCount, location, mediaEdits, publishing, slideRefs, sound, soundStartMs, token, visibility, waitUntilReady]);

  // Pré-écoute : la piste choisie joue en boucle depuis le début de l’extrait,
  // à la place du son de la vidéo. Elle suit `soundStartMs` : valider un
  // nouveau point de départ fait entendre le résultat. Pendant que la feuille
  // de découpe est ouverte, c'est elle qui fait écouter l'extrait (un seul
  // lecteur d'aperçu : la feuille a la priorité).
  const previewUrl = resolveMediaUrl(sound?.audioUrl ?? null);
  useEffect(() => {
    if (!sound || !previewUrl || trimOpen) {
      return;
    }
    void playSoundContinuously(
      'create-sound-preview',
      previewUrl,
      sound.durationMs ?? 0,
      soundStartMs,
    );
    return () => stopSoundPreview();
  }, [previewUrl, sound, soundStartMs, trimOpen]);

  if (!creation) {
    return <View style={styles.screen} />;
  }

  return (
    <View style={[styles.screen, { backgroundColor: FeedSurface.background }]}>
      <Stack.Screen options={{ headerShown: false, statusBarStyle: 'light' }} />
      <View
        style={[
          styles.topBar,
          {
            paddingTop: insets.top + Spacing.two,
            borderBottomColor: FeedSurface.onMediaFaint,
          },
        ]}>
        <Pressable
          onPress={() => router.back()}
          disabled={publishing}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={fr.social.back}>
          <Icon icon={ArrowLeft} size={22} color={FeedSurface.onMedia} />
        </Pressable>
        <ThemedText style={[Type.body, styles.topTitle, { color: FeedSurface.onMedia }]}>
          {fr.social.createPreviewTitle}
        </ThemedText>
        <Pressable
          onPress={() => void publish()}
          disabled={publishing}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={fr.social.createPublish}
          accessibilityState={{ disabled: publishing }}
          style={({ pressed }) => pressed && styles.pressed}>
          {publishing ? (
            <ActivityIndicator size="small" color={FeedSurface.accent} />
          ) : (
            <ThemedText style={[Type.body, styles.publishLabel, { color: FeedSurface.accent }]}>
              {fr.social.createPublish}
            </ThemedText>
          )}
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {/* Aperçu : vidéo unique en boucle, ou carrousel horizontal de photos. */}
        <View
          style={styles.mediaArea}
          onLayout={(event) =>
            setArea({
              width: event.nativeEvent.layout.width,
              height: event.nativeEvent.layout.height,
            })
          }>
          {singleVideo ? (
            area.width > 0 && area.height > 0 ? (
              // Vidéo seule : la composition est rejouée sur toute la zone,
              // comme le plein écran du fil — rotation comprise.
              <MediaFrame
                crop={singleEdit?.crop}
                rotation={singleEdit?.rotation ?? 0}
                mirrored={singleEdit?.mirrored ?? false}
                naturalWidth={singleVideo.width}
                naturalHeight={singleVideo.height}
                width={area.width}
                height={area.height}>
                <PreviewVideo
                  uri={singleVideo.uri}
                  filterKey={filter}
                  filterIntensity={filterIntensity}
                  adjustments={singleEdit?.adjustments}
                  // Une piste choisie remplace le son de la vidéo, comme au fil.
                  muted={sound !== null}
                />
              </MediaFrame>
            ) : (
              <PreviewVideo
                uri={singleVideo.uri}
                filterKey={filter}
                filterIntensity={filterIntensity}
                adjustments={singleEdit?.adjustments}
                muted={sound !== null}
              />
            )
          ) : slides.length > 0 && frame.width > 0 ? (
            // Cadre du fil : ratio du premier média, borné 4:5 – 1.91:1 comme
            // Instagram — ce qui est montré ici est ce qui sera publié.
            <View style={[styles.frame, { width: frame.width, height: frame.height }]}>
              <ScrollView
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                style={{ width: frame.width, height: frame.height }}
                contentContainerStyle={{ width: frame.width * slides.length }}
                onMomentumScrollEnd={(event) =>
                  setSlideIndex(
                    Math.min(
                      slides.length - 1,
                      Math.max(0, Math.round(event.nativeEvent.contentOffset.x / Math.max(1, frame.width))),
                    ),
                  )
                }>
                {slides.map((slide, index) => {
                  if (slide.kind === 'text') {
                    // Carte texte : même rendu que le fil et l'éditeur.
                    return (
                      <View
                        key={slide.id}
                        style={{ width: frame.width, height: frame.height }}>
                        <TextCarouselSlide
                          textSlide={slide.textSlide}
                          width={frame.width}
                          height={frame.height}
                        />
                      </View>
                    );
                  }
                  const asset = slide.asset;
                  const edit = editsByUri.get(asset.uri);
                  return (
                    <View key={asset.uri} style={{ width: frame.width, height: frame.height }}>
                      {asset.kind === 'video' && index === slideIndex ? (
                        <MediaFrame
                          crop={edit?.crop}
                          rotation={edit?.rotation ?? 0}
                          mirrored={edit?.mirrored ?? false}
                          naturalWidth={asset.width}
                          naturalHeight={asset.height}
                          width={frame.width}
                          height={frame.height}>
                          <PreviewVideo
                            uri={asset.uri}
                            filterKey={filter}
                            filterIntensity={filterIntensity}
                            adjustments={edit?.adjustments}
                            muted
                          />
                        </MediaFrame>
                      ) : (
                        <>
                          {asset.kind === 'video' ? (
                            <MediaFrame
                              crop={edit?.crop}
                              rotation={edit?.rotation ?? 0}
                              mirrored={edit?.mirrored ?? false}
                              naturalWidth={asset.width}
                              naturalHeight={asset.height}
                              width={frame.width}
                              height={frame.height}>
                              <VideoSlideThumb uri={asset.uri} />
                            </MediaFrame>
                          ) : (
                            <CroppedImage
                              uri={asset.uri}
                              crop={edit?.crop}
                              rotation={edit?.rotation}
                              mirrored={edit?.mirrored}
                              naturalWidth={asset.width}
                              naturalHeight={asset.height}
                              width={frame.width}
                              height={frame.height}
                              accessibilityLabel={asset.name}
                            />
                          )}
                          <MediaAdjustmentsOverlay adjustments={edit?.adjustments} />
                          <MediaFilterOverlay filterKey={filter} intensity={filterIntensity} />
                          {/* Texte incrusté : ce que verra le fil, au même
                              endroit et à la même échelle. */}
                          <MediaTextOverlay
                            text={edit?.text}
                            width={frame.width}
                            scale={edit?.textScale}
                            font={edit?.textFont}
                            color={edit?.textColor}
                            textStyle={edit?.textStyle}
                            textAlign={edit?.textAlign}
                            x={edit?.textX}
                            y={edit?.textY}
                            rotation={edit?.textRotation}
                            textAnimation={edit?.textAnimation}
                            textEffect={edit?.textEffect}
                          />
                        </>
                      )}
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          ) : null}
          {singleVideo ? (
            <MediaTextOverlay
              text={singleEdit?.text}
              width={area.width}
              scale={singleEdit?.textScale}
              font={singleEdit?.textFont}
              color={singleEdit?.textColor}
              textStyle={singleEdit?.textStyle}
              textAlign={singleEdit?.textAlign}
              x={singleEdit?.textX}
              y={singleEdit?.textY}
              rotation={singleEdit?.textRotation}
              textAnimation={singleEdit?.textAnimation}
              textEffect={singleEdit?.textEffect}
            />
          ) : null}
          {slides.length > 1 ? (
            <View style={styles.counterPill} pointerEvents="none">
              <ThemedText style={styles.counterText}>
                {fr.social.textPageIndicator(slideIndex + 1, slides.length)}
              </ThemedText>
            </View>
          ) : null}
        </View>

        <FilterStrip
          value={filter}
          onChange={(key) => {
            setFilter(key);
            if (key) {
              setFilterIntensity(100);
            }
          }}
          disabled={publishing}
          intensity={filterIntensity}
          onIntensityChange={setFilterIntensity}
        />

        <View
          style={[
            styles.composer,
            {
              borderTopColor: FeedSurface.onMediaFaint,
              paddingBottom: insets.bottom + Spacing.two,
            },
          ]}>
          <TextInput
            value={caption}
            onChangeText={setCaption}
            placeholder={fr.social.createCaptionPlaceholder}
            placeholderTextColor={FeedSurface.onMediaFaint}
            multiline
            maxLength={CAPTION_MAX}
            editable={!publishing}
            style={[styles.captionInput, { color: FeedSurface.onMedia }]}
            accessibilityLabel={fr.social.createCaptionLabel}
          />

          {/* Piste musicale, façon TikTok : une ligne discrète sur le média,
              et seulement sur une vidéo — une photo n'a pas d'audio. */}
          {canPickSound ? (
            <View style={styles.soundRow}>
              <Pressable
                onPress={() => router.push({ pathname: '/sounds', params: { pick: '1' } })}
                disabled={publishing}
                accessibilityRole="button"
                accessibilityLabel={fr.sound.add}
                style={({ pressed }) => [styles.soundButton, pressed && styles.soundPressed]}>
                <Icon icon={Music2} size={16} color={FeedSurface.onMedia} />
                <ThemedText numberOfLines={1} style={[Type.caption, { color: FeedSurface.onMedia, flexShrink: 1 }]}>
                  {sound
                    ? sound.artist
                      ? `${sound.title} · ${sound.artist}`
                      : sound.title
                    : fr.sound.add}
                </ThemedText>
              </Pressable>
              {sound ? (
                <Pressable
                  onPress={() => setTrimOpen(true)}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={fr.sound.trimTitle}
                  style={({ pressed }) => [pressed && styles.soundPressed]}>
                  <ThemedText numberOfLines={1} style={[Type.caption, { color: FeedSurface.onMediaFaint }]}>
                    {formatSoundTime(soundStartMs)}
                  </ThemedText>
                </Pressable>
              ) : null}
              {sound ? (
                <Pressable
                  onPress={() => {
                    setSound(null);
                    setSoundStartMs(0);
                  }}
                  hitSlop={8}
                  accessibilityRole="button"
                  accessibilityLabel={fr.sound.remove}
                  style={({ pressed }) => [pressed && styles.soundPressed]}>
                  <Icon icon={X} size={16} color={FeedSurface.onMediaFaint} />
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {/* Point de départ de l'extrait dans la piste choisie. */}
          <SoundTrimSheet
            visible={trimOpen}
            onClose={() => setTrimOpen(false)}
            startMs={soundStartMs}
            durationMs={sound?.durationMs ?? null}
            audioUrl={resolveMediaUrl(sound?.audioUrl ?? null)}
            onChange={setSoundStartMs}
            onValidate={() => setTrimOpen(false)}
          />

          {/* Lieu, comme Instagram : saisie, suggestions ou position. */}
          <LocationField
            token={token}
            value={location}
            onChange={setLocation}
            disabled={publishing}
            onError={setError}
          />

          {/* Paramètres avancés : J'aime masqués, commentaires désactivés. */}
          <View style={styles.optionsRow}>
            {[
              { key: 'likes', label: fr.social.hideLikeCount, on: hideLikeCount, set: setHideLikeCount },
              { key: 'comments', label: fr.social.turnOffComments, on: commentsDisabled, set: setCommentsDisabled },
            ].map((option) => (
              <Pressable
                key={option.key}
                onPress={() => option.set(!option.on)}
                disabled={publishing}
                accessibilityRole="switch"
                accessibilityState={{ checked: option.on }}
                style={[styles.visibilityChip, option.on && styles.visibilityChipActive]}>
                <ThemedText
                  style={[Type.caption, { color: option.on ? FeedSurface.onMedia : FeedSurface.onMediaSoft }]}>
                  {option.on ? '✓ ' : ''}
                  {option.label}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          <View style={styles.visibilityRow}>
            {VISIBILITIES.map((option) => {
              const active = visibility === option;
              return (
                <Pressable
                  key={option}
                  onPress={() => setVisibility(option)}
                  disabled={publishing}
                  accessibilityRole="button"
                  accessibilityLabel={VISIBILITY_LABELS[option]}
                  accessibilityState={{ selected: active }}
                  style={[styles.visibilityChip, active && styles.visibilityChipActive]}>
                  <ThemedText
                    style={[
                      Type.caption,
                      { color: active ? FeedSurface.onMedia : FeedSurface.onMediaSoft },
                    ]}>
                    {VISIBILITY_LABELS[option]}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          {progress ? (
            <View style={styles.progressRow}>
              <ActivityIndicator size="small" color={FeedSurface.accent} />
              <ThemedText type="caption" style={{ color: FeedSurface.onMediaSoft }}>
                {progress}
              </ThemedText>
            </View>
          ) : null}
          {error ? (
            <ThemedText type="caption" style={{ color: MediaSurface.error }}>
              {error}
            </ThemedText>
          ) : null}
        </View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** Vignette d'une vidéo du carrousel qui n'est pas la page visible. */
function VideoSlideThumb({ uri }: { uri: string }) {
  const [thumb, setThumb] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    void VideoThumbnails.getThumbnailAsync(uri, { time: 0 })
      .then((result) => {
        if (!cancelled) {
          setThumb(result.uri);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [uri]);
  return thumb ? (
    <Image source={{ uri: thumb }} style={StyleSheet.absoluteFill} contentFit="cover" />
  ) : (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: MediaSurface.background }]} />
  );
}

/**
 * Lecteur vidéo local pour l'aperçu : boucle, filtre par-dessus. Sans son dans
 * un carrousel (comme le fil), avec le son pour une vidéo seule.
 */
function PreviewVideo({
  uri,
  filterKey,
  filterIntensity = 100,
  adjustments,
  muted,
}: {
  uri: string;
  filterKey: string | null;
  filterIntensity?: number;
  adjustments?: Partial<MediaAdjustments> | null;
  muted: boolean;
}) {
  const player = useVideoPlayer(uri, (instance) => {
    instance.loop = true;
    instance.play();
  });
  // `muted` est impératif et suit la prop : choisir ou retirer une piste doit
  // couper ou rendre le son de la vidéo sans la recharger.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/immutability
    player.muted = muted;
  }, [muted, player]);
  return (
    <View style={StyleSheet.absoluteFill}>
      <VideoView
        player={player}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        nativeControls={false}
      />
      <MediaAdjustmentsOverlay adjustments={adjustments} />
      <MediaFilterOverlay filterKey={filterKey} intensity={filterIntensity} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingBottom: Spacing.two,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topTitle: { fontWeight: '700' },
  publishLabel: { fontWeight: '700' },
  mediaArea: {
    flex: 1,
    backgroundColor: MediaSurface.background,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  frame: {
    overflow: 'hidden',
  },
  counterPill: {
    position: 'absolute',
    top: Spacing.two,
    alignSelf: 'center',
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.half,
    borderRadius: Radii.full,
    backgroundColor: MediaSurface.overlay,
  },
  counterText: { ...Type.caption, color: MediaSurface.onSurface },
  composer: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
    gap: Spacing.two,
  },
  captionInput: {
    ...Type.body,
    fontSize: 16,
    lineHeight: 22,
    minHeight: 56,
    maxHeight: 120,
    textAlignVertical: 'top',
  },
  visibilityRow: { flexDirection: 'row', gap: Spacing.two },
  soundRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  soundButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.glass,
    minHeight: Spacing.five,
  },
  soundPressed: { opacity: 0.7 },
  optionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  visibilityChip: {
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.one,
    borderRadius: Radii.full,
    backgroundColor: FeedSurface.glass,
  },
  visibilityChipActive: { backgroundColor: FeedSurface.glassStrong },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
  },
  pressed: { opacity: 0.7 },
});
