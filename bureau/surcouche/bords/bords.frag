#version 440
// Les bords d'une liste qui défile (Bords.qml) : ce qui dépasse s'efface en douceur, en haut et en bas.
layout(location = 0) in vec2 qt_TexCoord0;
layout(location = 0) out vec4 fragColor;
layout(std140, binding = 0) uniform buf {
    mat4 qt_Matrix;
    float qt_Opacity;
    float hauteur;    // la hauteur de la liste, en points
    float haut;       // la longueur du fondu du haut (0 : rien au-dessus)
    float bas;        // et du bas
};
layout(binding = 1) uniform sampler2D source;

void main() {
    float y = qt_TexCoord0.y * hauteur;
    float a = haut > 0.5 ? smoothstep(0.0, haut, y) : 1.0;
    a *= bas > 0.5 ? smoothstep(0.0, bas, hauteur - y) : 1.0;
    fragColor = texture(source, qt_TexCoord0) * a * qt_Opacity;
}
