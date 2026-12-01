// ═══════════════════════════════════════════════════════════════════════════
// Base de ASSISTÊNCIA do atendente virtual: o que ele pode orientar o cliente a
// fazer sozinho. Tirada dos manuais (HT-08F PLUS e HT880 MIX) e dos vídeos oficiais
// da FRT (HT-8000 Plus: limpeza preventiva, limpeza e ajuste do sensor CIS).
// O administrador complementa pela tela (ajustes que os técnicos costumam fazer).
// REGRA: cada procedimento vale SÓ para o modelo em que está escrito.
// ═══════════════════════════════════════════════════════════════════════════

export const ID_ASSISTENCIA = "assistencia"
export const MAX_ASSISTENCIA_EXTRA = 20_000

export const ASSISTENCIA_BASE = `BASE DE ASSISTÊNCIA (contadoras de cédulas FRT). Cada bloco vale só para o modelo indicado.

CUIDADOS QUE VALEM PARA TODOS OS MODELOS
- Limpeza só com a máquina DESLIGADA no interruptor e FORA DA TOMADA. Não usar produtos químicos na máquina (a exceção é o pano com álcool no sensor CIS da HT-8000 Plus, como descrito lá).
- Usar tomada de três pinos com aterramento e o cabo que veio com a máquina. Não derramar líquido. Não abrir o alimentador com a máquina funcionando.
- Cédulas: não contar úmidas, muito manchadas, rasgadas, com adesivo, dobradas ou enroladas (endireitar antes). Tirar clipes, elásticos, grampos, pedaços de papel e moedas do maço. Bater o maço para alinhar as bordas e colocar NO CENTRO do alimentador; maço torto ou de lado causa erro de contagem. Maços de notas novas podem vir grudados: soltar antes.
- Os sensores são ópticos: poeira e sujeira neles causam erro de contagem.

═══ MODELO HT-08F PLUS (também escrito HT-08 FPLUS) — contadora de cédulas ═══
TECLAS: START (inicia, retoma depois de resolver um erro, zera o número contado). DD (detecção de dimensão: guarda o tamanho da primeira nota e para se vier uma menor ou maior). IR, MG, UV (ligam cada detecção de nota suspeita; a máquina para se detectar). DENO (denominação, para valor misto). SPEED (velocidade: baixa, média, alta). BATCH + teclado numérico (lote de 1 a 999: a máquina para ao atingir o lote). CLEAR. AUTO (contagem automática ou manual). ADD (soma os maços seguidos; desligado, cada maço começa do zero). A tecla CUR não está disponível nessa versão.
DICA DE USO: com notas sujas misturadas, não usar a função AUTO (a detecção pode falhar).
CÓDIGOS NA TELA E O QUE FAZER:
- EA — nota suspeita pela detecção UV. Retire a ÚLTIMA nota do empilhador, confira, e pressione START para continuar (reconte as outras notas do empilhador). Se alarmar em nota verdadeira, a sensibilidade UV pode estar alta: segure a tecla "1" por 3 segundos, a tela mostra "AXX" (nível atual), digite o nível de 0 a 9 e confirme com START. Diminua um nível por vez e teste.
- Eb — nota suspeita pela detecção MG (magnética). Retire a última nota do empilhador e pressione START. Sensibilidade MG: segure a tecla "2" por 3 segundos, a tela mostra "BXX", escolha de 0 a 9 e confirme com START.
- Ed (ou "E d") — nota dupla / duplicada (detecção IR). Retire a nota detectada do empilhador e pressione START. Sensibilidade IR: segure a tecla "4" por 3 segundos, a tela mostra "r**", escolha de 0 a 9 e confirme com START.
- EH — meia nota. Retire a nota detectada (é a última do empilhador), reconte as outras e pressione START.
- EC — nota presa / notas grudadas. Confira todas as notas do alimentador, recoloque e pressione START.
- EA2 — ficou nota no empilhador. Retire as notas do empilhador.
- EA3 — problema no sensor de velocidade. Limpe o sensor (máquina desligada, com a escova que acompanha). Se continuar, é assistência.
- EAr — sensor de contagem da direita. EAL — sensor de contagem da esquerda. Limpe o sensor com a escova. Se continuar, é assistência.
- Parando sempre por tamanho (função DD): retire as notas do alimentador e do empilhador, veja se há rasgos ou dobras e reinicie a contagem. Sensibilidade DD: segure a tecla "3" por 3 segundos, a tela mostra "DXX", escolha de 0 a 9 e confirme com START. (A DD detecta diferença de tamanho de 4 mm ou mais.)
LIMPEZA DIÁRIA (máquina desligada, com a escova que acompanha, sem produto químico): sensores de comprimento (em cima, perto do alimentador), sensores de contagem (embaixo, na saída), sensor de inicialização automática (no alimentador) e sensor predefinido (no empilhador). Limpar também o alimentador e o empilhador, onde se acumulam papel e poeira.
NÃO ORIENTAR: mexer no parafuso de ajuste da espessura da cédula (o manual não traz o procedimento) e trocar sensor: isso é assistência.

═══ MODELO HT880 MIX — contadora de cédulas mistas, tela sensível ao toque ═══
TECLAS: CUR/MENU (escolhe a moeda). MODE (modo de trabalho): MISTO (soma cédulas misturadas e detecta falsas), SIN VAL (separa as denominações diferentes), OLD/NEW (separa versões e denominações diferentes), COUNT (só conta, SEM detectar falsificação). CLEAR/BACK (segurar 3 segundos limpa os dados da contagem). START/CONFIRM (inicia ou para). ADD (liga/desliga a soma). REPORT (mostra o relatório; depois PRINT imprime). PRINT (imprime o resultado; segurar 3 segundos imprime os números de série). AUTO (contagem automática ou manual). BATCH (lote: define o número e confirma com START/CONFIRM). Setas (mudam a página da lista de moedas ou do relatório).
LUZ INDICADORA: vermelha ao ligar; fica verde quando a inicialização termina. Verde = cédula reconhecida como verdadeira. Vermelha = cédula suspeita.
CÉDULA PRESA: abra a tampa traseira (pelo puxador atrás da máquina) e retire as cédulas. Feche bem a tampa.
ERROS DURANTE A CONTAGEM (o que significam): E1 (122) UV ERROR = cédula suspeita no ultravioleta. E2 (155) DB ERROR = cédula dupla. E10 (56) IMAGE ERROR = imagem da cédula anormal. E11 (11) WIDTH ERROR = cédula de largura/lote suspeito. E14 (161) DENOMINATION ERROR = denominação diferente. E15 (183) IMAGE SIGNAL ERROR = imagem da cédula não detectada. E20 (92) MT ERROR = suspeita no magnético. E30 IR ERROR = suspeita no infravermelho. Nesses casos: retire a cédula apontada, confira e reconte. Se repetir com cédulas boas e bem colocadas, é assistência.
ERROS AO LIGAR (nome em vermelho na tela): "Hall" = a tampa traseira não foi fechada direito: feche bem a tampa traseira e ligue de novo. "Start", "MG", "MG Left", "MG Right", "UV", "Speed", "Keyboard" e "Clear" = problema no sensor ou no teclado indicado: é assistência (o manual não traz conserto para o cliente).
ACOMPANHA A MÁQUINA: pano de limpeza CIS, barra e papel de calibração CIS e escova.
NÃO ORIENTAR: o parafuso de ajuste (vem fixado de fábrica) e a calibração do CIS deste modelo (o manual não traz o passo a passo): isso é assistência.

═══ MODELO HT-8000 PLUS (no painel: FRT-8000 PLUS) — vídeos oficiais da FRT ═══
1) LIMPEZA DO SENSOR CIS (primeiro passo quando a máquina passa a rejeitar cédulas boas ou a dar erro de leitura):
   a) Desligue o equipamento. b) Levante a tampa central. c) Com um pano com álcool, limpe o sensor CIS superior e o inferior. d) Feche a tampa e ligue o equipamento novamente.
2) AJUSTE DO SENSOR CIS (só se a limpeza do CIS não resolveu):
   a) Com a máquina ligada, pressione a tecla CUR e depois a opção Setting. b) Levante a tampa central e insira um papel branco. c) Na opção Adjust, digite a senha 1212 e pressione a tecla CUR. d) Aguarde: ao terminar, aparece "Adjusted Successfull". e) Desligue o equipamento, retire o papel branco e ligue novamente.
3) LIMPEZA PREVENTIVA (poeira acumulada):
   a) Com o equipamento DESLIGADO e fora da tomada, retire a gaveta de rejeito e a gaveta traseira. b) Com uma chave Philips, retire os parafusos e abra as tampas laterais. c) Passe um jato de ar em todo o equipamento, inclusive nas gavetas. Não toque nas placas nem nos fios. d) Feche as tampas laterais e coloque as gavetas de volta. e) Ligue o equipamento.
Se depois disso o problema continuar, é assistência.`
