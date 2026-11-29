import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * Route tampon « Découvrir » : la recherche vit désormais sur `/search`,
 * ouverte par la loupe du fil. Ce redirect conserve les liens existants —
 * hashtags, recherches — en les reportant sur la page de recherche avec la
 * requête (`?q=`), que `SearchView` lit dans les paramètres de la route.
 */
export default function DiscoverRedirect() {
  const params = useLocalSearchParams();
  return <Redirect href={{ pathname: '/search', params }} />;
}
