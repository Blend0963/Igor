#version 440
// Le verre liquide d'Igor (croquis 223, verre clair) : une feuille à bord bombé posée sur l'image floutée de l'écran. Près
// du bord, la lumière est déviée vers l'intérieur, comme par une lentille ; au centre, rien ne bouge. L'ombre est
// dessinée ici aussi, dehors seulement : elle ne salit jamais le verre.
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float rayon;
    float tranche;    // largeur du bord bombé, en points
    float force;      // déviation la plus grande, en points
    vec2 taille;      // la feuille, en points
    vec2 origine;     // son coin, dans l'écran
    vec2 ecran;       // l'écran, en points
    float marge;      // la place de l'ombre autour de la feuille
    float teinte;     // part du gris fumé, de 0 à 1
    float image;      // 1 : une image de l'écran est là ; 0 : une simple teinte (le compositeur floute derrière)
    float seul;       // l'opacité de cette teinte
};
layout(binding = 1) uniform sampler2D source;

// Distance au bord d'un rectangle arrondi : négative dedans.
float bord(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r; }
float hasard(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
    vec2 px = qt_TexCoord0 * (taille + 2.0 * marge) - marge, p = px - taille * 0.5, b = taille * 0.5;
    float r = min(rayon, min(b.x, b.y));
    float d = bord(p, b, r), dedans = 1.0 - smoothstep(-0.5, 0.5, d);

    float loin = bord(p - vec2(0.0, 18.0), max(b - 10.0, 1.0), max(r - 10.0, 1.0));
    float pres = bord(p - vec2(0.0, 2.0), b, r);
    float ombre = 0.50 * (1.0 - smoothstep(-26.0, 34.0, loin)) + 0.16 * (1.0 - smoothstep(-4.0, 7.0, pres));

    float h = 0.5;
    vec2 n = vec2(bord(p + vec2(h, 0.0), b, r) - bord(p - vec2(h, 0.0), b, r), bord(p + vec2(0.0, h), b, r) - bord(p - vec2(0.0, h), b, r));
    n = length(n) > 0.0001 ? normalize(n) : vec2(0.0);
    float c = 1.0 - clamp(-d / tranche, 0.0, 1.0);
    float pente = pow(1.0 - sqrt(max(0.0, 1.0 - c * c)), 0.8);

    vec3 gris = vec3(0.118, 0.114, 0.110), verre = gris;
    float a = seul;
    if (image > 0.5) {
        vec3 fond = texture(source, clamp((origine + px - n * pente * force) / ecran, vec2(0.0), vec2(1.0))).rgb;
        fond = max(vec3(0.0), mix(vec3(dot(fond, vec3(0.2126, 0.7152, 0.0722))), fond, 1.35)) * 0.92;
        // Devant une page blanche, le verre fume davantage, pour que le texte clair reste lisible : la lumière de derrière
        // passe telle quelle jusqu'à 0,15, puis plafonne à 0,25. La couleur, elle, est gardée.
        float clair = dot(fond, vec3(0.2126, 0.7152, 0.0722));
        if (clair > 0.15) fond *= (0.15 + 0.10 * (1.0 - exp(-(clair - 0.15) / 0.10))) / clair;
        verre = mix(fond, gris, teinte);
        a = 1.0;
    }
    // La lumière vient d'en haut à gauche : un reflet fin dans ce coin, son écho dans le coin opposé, rien ailleurs.
    float angle = dot(n, vec2(-0.7071));
    float trait = smoothstep(-1.7, -0.9, d);
    float reflet = trait * (0.30 * pow(max(angle, 0.0), 3.0) + 0.15 * pow(max(-angle, 0.0), 3.0) + 0.02) + 0.028 * c * c * (0.5 + 0.5 * angle);
    reflet += (hasard(gl_FragCoord.xy) - 0.5) / 255.0;                 // casse les paliers des dégradés sombres

    vec4 feuille = vec4(clamp(verre * a + reflet, 0.0, 1.0), min(1.0, a + max(reflet, 0.0)));
    fragColor = mix(vec4(0.0, 0.0, 0.0, ombre), feuille, dedans) * qt_Opacity;
}
