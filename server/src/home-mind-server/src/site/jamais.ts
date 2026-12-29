/** Ce qu'aucune porte ni aucun bouton d'Igor ne lance chez Home Assistant. La seule liste : ne pas la recopier. */
export const NEVER = /^(hassio\.|homeassistant\.(stop|restart|reload_all|reload_core_config|set_location)$|shell_command\.|python_script\.|pyscript\.|recorder\.|backup\.|system_log\.|logger\.|persistent_notification\.dismiss_all$|nives\.dns_rule$)/;
