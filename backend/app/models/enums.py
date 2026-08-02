import enum

class RoleEnum(str, enum.Enum):
    EXPLOITANT = "EXPLOITANT"
    CHEF_DE_QUART = "CHEF_DE_QUART"
    INGENIEUR = "INGENIEUR"
    ADMINISTRATEUR = "ADMINISTRATEUR"

class EtatGroupeEnum(str, enum.Enum):
    EN_SERVICE = "EN_SERVICE"
    ARRETE = "ARRETE"
    EN_MAINTENANCE = "EN_MAINTENANCE"
    INDISPONIBLE = "INDISPONIBLE"

class GraviteAlerteEnum(str, enum.Enum):
    INFO = "INFO"
    AVERTISSEMENT = "AVERTISSEMENT"
    CRITIQUE = "CRITIQUE"