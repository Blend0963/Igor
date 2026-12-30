// Le terminal de la fenêtre « Igor » : QTermWidget (le moteur de Konsole), offert au programme Python par quelques fonctions C.
// Un vrai composant de la fenêtre, posé PAR-DESSUS la page : jamais une page web. La page n'en voit ni n'en écrit un octet.
#include <QByteArray>
#include <QFont>
#include <QSocketNotifier>
#include <QWidget>
#include <qtermwidget.h>

#include <cerrno>
#include <sys/ioctl.h>
#include <sys/stat.h>
#include <sys/sysmacros.h>
#include <termios.h>
#include <unistd.h>

namespace {
QTermWidget *de(void *p) { return static_cast<QTermWidget *>(static_cast<QWidget *>(p)); }

// L'autre bout du pseudo-terminal, celui que QTermWidget lit sans le donner. Même numéro : même pseudo-terminal.
int maitre(int esclave) {
    struct stat s;
    if (esclave < 0 || fstat(esclave, &s) != 0) return -1;
    for (int fd = 3, n = -1; fd < 1024; fd++)
        if (ioctl(fd, TIOCGPTN, &n) == 0 && n == static_cast<int>(minor(s.st_rdev))) return fd;
    return -1;
}

// Sans programme lancé d'ici, QTermWidget n'écrit pas la frappe : il l'annonce (`sendData`). La voici portée au
// pseudo-terminal, dans l'ordre et sans jamais attendre (un long collage part au rythme où on le lit).
class Frappe : public QObject {
public:
    Frappe(QTermWidget *t, int fd) : QObject(t), fd_(fd), pret_(fd, QSocketNotifier::Write) {
        pret_.setEnabled(false);
        connect(&pret_, &QSocketNotifier::activated, this, [this] { vider(); });
        connect(t, &QTermWidget::sendData, this, [this](const char *d, int n) {
            if (n <= 0 || attente_.size() + n > MAX) return;
            attente_.append(d, n);
            vider();
        });
    }
private:
    static constexpr qsizetype MAX = 4 << 20;
    void vider() {
        while (!attente_.isEmpty()) {
            const ssize_t n = ::write(fd_, attente_.constData(), static_cast<size_t>(attente_.size() < 1024 ? attente_.size() : 1024));
            if (n > 0) { attente_.remove(0, n); continue; }
            if (n < 0 && errno == EINTR) continue;
            if (n < 0 && errno != EAGAIN) attente_.clear();      // plus personne au bout
            break;
        }
        pret_.setEnabled(!attente_.isEmpty());
    }
    int fd_;
    QSocketNotifier pret_;
    QByteArray attente_;
};
}

extern "C" {
// Un terminal vide, enfant de `parent`. `couleurs` : le dossier qui contient Igor.colorscheme.
void *igor_terminal_neuf(void *parent, const char *couleurs, const char *police, int taille) {
    static bool lu = false;
    if (!lu) { QTermWidget::addCustomColorSchemeDir(QString::fromUtf8(couleurs)); lu = true; }
    auto *t = new QTermWidget(0, static_cast<QWidget *>(parent));
    t->setColorScheme(QStringLiteral("Igor"));
    t->setKeyBindings(QStringLiteral("default"));
    t->setScrollBarPosition(QTermWidgetInterface::NoScrollBar);     // c'est tmux qui tient le défilement
    t->setHistorySize(0);
    t->setTerminalSizeHint(false);
    t->setFlowControlEnabled(false);
    t->setConfirmMultilinePaste(false);
    t->setOsc8HyperlinksEnabled(false);
    t->setLinkTooltipsEnabled(false);
    t->setBidiEnabled(false);
    t->setBlinkingCursor(false);
    t->setMargin(0);
    QFont f(QString::fromUtf8(police));
    f.setPixelSize(taille);
    f.setStyleHint(QFont::Monospace);
    f.setFixedPitch(true);
    t->setTerminalFont(f);
    return static_cast<QWidget *>(t);
}
void igor_terminal_police(void *p, const char *police, int taille) {
    QFont f(QString::fromUtf8(police));
    f.setPixelSize(taille);
    f.setStyleHint(QFont::Monospace);
    f.setFixedPitch(true);
    de(p)->setTerminalFont(f);
}
// Ouvre le pseudo-terminal et rend le descripteur de son bout « programme ». Aucun programme n'est lancé d'ici : c'est
// igor-poste, hors de la cloison, qui y branche tmux (il le reçoit par sa prise). Négatif : impossible.
int igor_terminal_brancher(void *p) {
    QTermWidget *t = de(p);
    t->startTerminalTeletype();
    const int esclave = t->getPtySlaveFd(), fd = maitre(esclave);
    if (fd < 0) return -1;
    new Frappe(t, fd);
    return esclave;
}
int igor_terminal_colonnes(void *p) { return de(p)->screenColumnsCount(); }
int igor_terminal_lignes(void *p) { return de(p)->screenLinesCount(); }
}
