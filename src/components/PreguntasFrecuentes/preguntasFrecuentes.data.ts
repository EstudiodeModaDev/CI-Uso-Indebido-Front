// Contenido de la página pública de preguntas frecuentes.
// Para agregar o cambiar una pregunta basta con editar esta lista.

export interface RespuestaCaso {
  titulo: string
  texto: string
}

export interface PreguntaFrecuente {
  pregunta: string
  respuesta?: string
  // Respuestas que cambian según el tipo de usuario.
  casos?: RespuestaCaso[]
}

export interface GrupoPreguntas {
  titulo: string
  preguntas: PreguntaFrecuente[]
}

export const PREGUNTAS_FRECUENTES: GrupoPreguntas[] = [
  {
    titulo: 'Uso del descuento',
    preguntas: [
      {
        pregunta: '¿Puedo utilizar el descuento en cualquier tienda?',
        respuesta:
          'El descuento podrá utilizarse en las tiendas autorizadas por la compañía, de acuerdo con las condiciones establecidas para el beneficio.',
      },
      {
        pregunta: '¿Cómo se valida mi identidad para acceder al descuento?',
        respuesta:
          'El personal de la tienda consultará tu número de identificación en el sistema. Si estás registrado, se visualizarán tus datos y podrás continuar con el proceso de validación.',
      },
      {
        pregunta:
          '¿Qué debo hacer si mis datos personales están desactualizados, incorrectos o no aparecen en el sistema?',
        casos: [
          {
            titulo: 'Personal EDM',
            texto:
              'Si identificas que tu información personal, como el correo electrónico o número de celular, está desactualizada o es incorrecta, ingresa a You y actualiza tu información. Una vez actualizados tus datos en el sistema, podrás continuar con el proceso de redención del descuento.',
          },
          {
            titulo: 'Socios comerciales, franquiciados, aliados y proveedores estratégicos',
            texto:
              'Debes solicitar la actualización de tus datos a tu contacto en EDM. El personal de la tienda no podrá modificar esta información desde la aplicación.',
          },
        ],
      },
    ],
  },
  {
    titulo: 'Código de verificación',
    preguntas: [
      {
        pregunta: '¿Qué hago si no recibo el código de verificación?',
        respuesta:
          'Verifica la bandeja de entrada, correo no deseado o spam. El mensaje será enviado desde la cuenta System Alert. Si no lo recibes, solicita apoyo al personal de la tienda para revisar el proceso.',
      },
      {
        pregunta: '¿Qué sucede si el código vence?',
        respuesta:
          'Deberás solicitar la generación de un nuevo código para continuar con el proceso de redención.',
      },
      {
        pregunta: '¿Puedo compartir mi código con otra persona?',
        respuesta:
          'No. El código es personal y se utiliza para validar la identidad del beneficiario durante la compra.',
      },
      {
        pregunta: '¿Puedo utilizar el mismo código para varias compras?',
        respuesta:
          'No. El código OTP es de un solo uso y está asociado a una validación específica.',
      },
      {
        pregunta: '¿Qué sucede si ingreso incorrectamente el código?',
        respuesta:
          'Deberás verificar que el código ingresado corresponda al recibido en tu correo electrónico y que aún se encuentre vigente.',
      },
    ],
  },
  {
    titulo: 'Soporte y seguridad',
    preguntas: [
      {
        pregunta: '¿Qué debo hacer si se presenta una falla en la aplicación?',
        respuesta:
          'Si presentas algún inconveniente o falla durante el uso de la aplicación, debes reportarlo al área de Desarrollo, contactando a Daniel Palacios, para su revisión y solución.',
      },
      {
        pregunta: '¿Qué debo hacer si se presenta un error durante la redención?',
        respuesta:
          'Informa al personal de la tienda para que se revise la novedad y se gestione a través del canal de soporte correspondiente.',
      },
      {
        pregunta: '¿Quién puede consultar la información de las redenciones?',
        respuesta:
          'El personal autorizado para administrar la aplicación podrá consultar los códigos generados, los valores de compra, sus estados y reportar posibles anomalías.',
      },
      {
        pregunta: '¿Qué hago si identifico una compra o redención que no reconozco?',
        respuesta:
          'Debes reportar la situación al responsable del proceso para que se revise la novedad y se realicen las validaciones correspondientes.',
      },
    ],
  },
]
