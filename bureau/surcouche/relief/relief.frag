#version 440
// Le relief doux d'Igor (croquis 227) : une bosse (deux ombres dehors, l'une sombre en bas à droite, l'autre claire en haut
// à gauche) ou une gorge (les mêmes, dedans). Les ombres du dehors ne passent jamais sous la forme : le verre reste propre.
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float rayon;
    vec2 taille;      // la forme, en points
    vec4 haute;       // la couleur en haut à gauche (déjà multipliée par son opacité, comme Qt la donne)
    vec4 basse;       // et en bas à droite
    float marge;      // la place des ombres autour
    float bosse;      // de 0 à 1 : la force des ombres du dehors
    float gorge;      // de 0 à 1 : celle des ombres du dedans
    float grain;      // l'échelle des ombres (1 : un bouton ; 0,6 : une petite pièce)
};

float bord(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }
// La part d'une ombre floue (flou de `f` points) à la distance d de son bord.
float flou(float d, float f) { return 1.0 / (1.0 + exp(clamp(3.4 * d / f, -30.0, 30.0))); }

void main() {
    vec2 px = qt_TexCoord0 * (taille + 2.0 * marge) - marge, p = px - taille * 0.5, b = taille * 0.5;
    float r = min(rayon, min(b.x, b.y)), g = grain;
    float d = bord(p, b, r), dedans = 1.0 - smoothstep(-0.5, 0.5, d);

    // le dégradé, à 145° comme sur les croquis
    vec2 sens = vec2(0.574, 0.819);
    float t = clamp(dot(p, sens) / (abs(taille.x * sens.x) + abs(taille.y * sens.y)) + 0.5, 0.0, 1.0);
    vec4 fond = mix(haute, basse, t);

    // dehors
    float noir = 0.42 * bosse * flou(bord(p - vec2(5.0, 5.0) * g, b, r), 12.0 * g);
    float clair = 0.055 * bosse * flou(bord(p + vec2(4.0, 4.0) * g, b, r), 10.0 * g);
    vec4 dehors = vec4(vec3(clair * (1.0 - noir)), noir + clair * (1.0 - noir));

    // dedans : ce que l'ombre du bord recouvre, décalée vers l'intérieur
    float creux = 0.50 * gorge * (1.0 - flou(bord(p - vec2(4.0, 4.0) * g, b, r), 9.0 * g));
    float reflet = 0.05 * gorge * (1.0 - flou(bord(p + vec2(3.0, 3.0) * g, b, r), 7.0 * g));
    vec4 c = vec4(vec3(reflet), reflet) + fond * (1.0 - reflet);
    c = vec4(0.0, 0.0, 0.0, creux) + c * (1.0 - creux);

    fragColor = mix(dehors, c, dedans) * qt_Opacity;
}
