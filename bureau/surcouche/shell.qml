import QtQuick
import Quickshell
import qs.barre
import qs.fond
import qs.panneaux
import qs.services

// La surcouche du bureau d'Igor. Elle habille, elle ne protège rien : l'écran de verrouillage et les demandes de
// mot de passe restent ceux du système. Sans le service d'Igor, tout le reste marche.
ShellRoot {
    Commandes {}
    Variants {
        model: Quickshell.screens
        Scope {
            id: parEcran
            required property var modelData
            readonly property int rang: Quickshell.screens.indexOf(modelData)
            Fond { screen: parEcran.modelData }
            Barre { screen: parEcran.modelData; rang: parEcran.rang }
            Calque { screen: parEcran.modelData; rang: parEcran.rang }
            LazyLoader {
                active: parEcran.rang === 0
                Indicateur { screen: parEcran.modelData }
            }
            LazyLoader {
                active: parEcran.rang === 0
                Notifications { screen: parEcran.modelData }
            }
        }
    }
}
