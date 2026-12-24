# Exigences de traitement des photos — FSF Burundi

Ce document fixe les critères d'acceptation de la future administration photo. Il décrit un comportement attendu ; il ne signifie pas que l'interface d'administration ou le traitement d'images sont déjà disponibles.

## Compression obligatoire dans le navigateur

Les images doivent être traitées automatiquement sur le téléphone ou l'ordinateur, avant tout envoi vers le stockage définitif. L'utilisateur ne doit pas avoir à réduire manuellement ses photos.

1. Accepter les images JPEG et PNG. Prendre en charge HEIC/HEIF lorsqu'une bibliothèque fiable est intégrée et testée ; sinon afficher une erreur claire avant l'envoi.
2. Corriger l'orientation EXIF avant de produire l'aperçu et le fichier final, notamment pour les photos portrait prises au téléphone.
3. Limiter la largeur à 1 200 pixels maximum et la surface totale à 12 mégapixels, conserver les proportions et ne jamais agrandir une image plus petite.
4. Convertir le fichier final en JPEG avec une qualité initiale proche de 80 %. Aplatir les transparences PNG sur un fond neutre adapté avant la conversion.
5. Si le résultat dépasse 500 Ko, recommencer automatiquement avec une qualité ou une dimension progressivement réduite. Cible indicative : 200 à 300 Ko. Le plafond absolu accepté avant envoi est inférieur à 500 Ko.
6. Ne jamais transmettre le fichier original lorsque la compression échoue, lorsqu'il reste au-dessus du plafond ou lorsque le fichier n'est pas une image prise en charge.

## Aperçu et messages utilisateur

Avant l'envoi, l'interface doit afficher l'aperçu final ainsi que son poids et ses dimensions, par exemple : « Photo prête : 1200 × 900, 280 Ko ».

En cas de fichier invalide, format non pris en charge, erreur de lecture, erreur d'orientation ou échec de compression, afficher un message compréhensible en français et bloquer l'envoi. Aucun envoi de secours du fichier original n'est autorisé.

Le serveur doit également refuser les fichiers qui dépassent le plafond ou ne correspondent pas au type et au format réellement acceptés ; le contrôle navigateur ne remplace pas la validation serveur.

## Galerie publique

- Toutes les vignettes utilisent des cadres de hauteur cohérente.
- Les images utilisent `object-fit: cover` sans déformation.
- Ajouter `loading="lazy"` aux images qui ne sont pas immédiatement visibles.
- Le texte alternatif doit décrire l'image sans révéler l'identité, la situation médicale, l'adresse ou d'autres informations sensibles d'un enfant.

## Critères d'acceptation

Le test doit être réalisé depuis un véritable téléphone, avec une photo originale de plus de 4 Mo :

- l'image affichée après traitement respecte l'orientation attendue ;
- les proportions sont conservées et la largeur finale ne dépasse pas 1 200 px ;
- l'aperçu, les dimensions et le poids sont visibles avant validation ;
- le fichier reçu par le stockage est inférieur à 500 Ko ;
- la différence visuelle est acceptable à l'affichage normal ;
- une erreur de traitement empêche réellement l'envoi du fichier.

Le test doit vérifier le fichier réellement reçu côté stockage, et non uniquement la taille annoncée par le navigateur.

## Dépendances et état

La conversion HEIC/HEIF nécessite une dépendance fiable, explicitement intégrée au projet et couverte par des tests sur appareils mobiles. Tant que ce support n'est pas validé, le format doit être refusé avec un message clair plutôt que transmis sans conversion.

**État à la date de ce PR : exigences documentées uniquement.** L'interface, la bibliothèque de traitement, les contrôles serveur et les tests mobiles restent à développer avant toute publication de photos.
