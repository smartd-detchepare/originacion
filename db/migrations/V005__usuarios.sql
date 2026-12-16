-- Usuarios del login simulado (T9.1). Tabla temporal: existe mientras no haya Entra en dev (AUTH_MODE=local).
-- Sin borrado: un usuario se desactiva (activo = false). `version` sube en cada escritura (control optimista).
CREATE TABLE mantenedor_config.usuario (
  id                  STRING(36)  NOT NULL,   -- UUID v4
  correo              STRING(256) NOT NULL,   -- siempre en minúsculas, único
  nombre              STRING(200) NOT NULL,
  rol                 STRING(20)  NOT NULL,   -- Admin | Editor | Lector
  activo              BOOL        NOT NULL,
  version             INT64       NOT NULL,
  creado_en           TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_en      TIMESTAMP   NOT NULL OPTIONS (allow_commit_timestamp = true),
  actualizado_por     STRING(256) NOT NULL,   -- correo o 'carga-inicial'
  CONSTRAINT usuario_rol_valido CHECK (rol IN ('Admin', 'Editor', 'Lector')),
  CONSTRAINT usuario_correo_minuscula CHECK (correo = LOWER(correo)),
) PRIMARY KEY (id);

CREATE UNIQUE INDEX mantenedor_config.usuario_correo_unico ON mantenedor_config.usuario (correo);

-- Documentación (no se edita V001): `auditoria.seccion` admite además el valor 'usuarios',
-- y `auditoria.entidad` el valor 'usuario' (cambios hechos desde la pantalla de usuarios).
