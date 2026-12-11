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
- ATENÇÃO: a HT-08F NÃO tem código E1 (confirmado pela FRT). Se o cliente disser "E1" nessa máquina, quase sempre é o EA lido errado (no visor o "A" parece outro caractere): explique isso com gentileza, peça para ele conferir (ou mandar foto) e siga o procedimento do EA.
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
Se depois disso o problema continuar, é assistência.

═══ MODELO HT S8000 (também escrito S8000 ou HT-S8000) — procedimento oficial da FRT para FALHAS NA CONTAGEM ═══
Fazer na ordem, um passo por mensagem, esperando o cliente confirmar:
1) LIMPEZA DO SENSOR CIS: a) Desligue o equipamento e retire o cabo da tomada. b) Com um pano levemente umedecido com álcool, limpe com cuidado o sensor CIS na parte superior e na parte inferior do leitor. c) Espere secar por completo antes de ligar.
2) PAPEL BRANCO: corte uma folha sulfite A4 branca no tamanho de 12 cm de altura por 20 cm de largura.
3) AJUSTE DO SENSOR CIS: a) Com o equipamento ligado, pressione e segure o botão CUR para abrir o menu. b) Selecione a opção 3 – Setting e depois CIS Adjust; pressione CUR de novo. c) Abra a gaveta superior, coloque o papel branco no local indicado e feche a gaveta. d) Digite 1 2 1 2 e pressione CUR para iniciar. e) Aguarde aparecer na tela "Ajuste Sucesso".
4) CÉDULA ROSA: abra a gaveta superior e retire o papel branco. Pegue a cédula rosa que acompanha o manual, coloque na parte superior como numa contagem normal e pressione START.
5) FINALIZAÇÃO: retire a cédula rosa, desligue o equipamento, ligue de novo e faça um teste de contagem.
A FRT também tem um vídeo desse procedimento: se o cliente pedir, registre no resumo que ele quer o vídeo (você não envia vídeo).
Se a falha na contagem continuar depois disso, ou se o problema for outro, é assistência.

═══ MODELO HT 09 MIX (também escrito HT09 ou HT-09 MIX) — contadora de cédulas mista — procedimento oficial da FRT ═══
1) LIMPEZA TÉCNICA (primeiro passo quando a máquina passa a falhar; também é a limpeza periódica): a) Desligue o equipamento. b) Com um pincel, remova poeira e sujeira das áreas internas visíveis e dos sensores acessíveis. c) Limpe também as áreas superiores e demais partes acessíveis, sem forçar componentes. d) Confira se não ficou resíduo ou objeto obstruindo o mecanismo. Não use objeto pontiagudo nem force sensores.
2) AJUSTE – ECODE ADJUST (só se a limpeza não resolveu): a) Com o equipamento ligado, pressione e segure o botão CUR. b) Digite a senha 1 2 1 2; o menu aparece na tela. c) Selecione a opção 1 – Settings e pressione ENTER. d) Acesse a opção 9 – Ecode Adjust e pressione ENTER. e) Pressione START para iniciar o ajuste e aguarde terminar. f) Desligue o equipamento e ligue de novo. g) Faça um teste de contagem.
Se o problema continuar, é assistência. Este procedimento NÃO ensina a retirar cédula enroscada na HT 09 MIX: nesse caso oriente só a desligar a máquina e não forçar o mecanismo, e encaminhe para a assistência.

═══ MODELO HT 07 MIX (também escrito HT07 ou HT-07 MIX) — contadora de cédulas — procedimento oficial da FRT ═══
1) LIMPEZA TÉCNICA (primeiro passo quando a máquina passa a falhar; também é a limpeza periódica): com o equipamento desligado, use um pincel para remover poeira e resíduos das áreas internas visíveis, da parte superior e das áreas acessíveis. Confira se não ficou resíduo e faça um teste de funcionamento.
2) CODE ADJUST (só se a limpeza não resolveu): a) Pressione e segure o botão CUR. b) Digite a senha 1212 e aguarde o menu aparecer. c) Selecione a opção 1 – Settings e pressione ENTER. d) Selecione a opção 9 – Ecode Adjust e pressione ENTER. e) Pressione START para fazer o ajuste. f) Desligue o equipamento e ligue de novo. g) Faça um teste de contagem.
Se o problema continuar, é assistência.

═══ MODELO HT 08F (também escrito HT-08F e HT-08F PLUS) — procedimento oficial da FRT: limpeza superficial e CÉDULA ENROSCADA ═══
1) LIMPEZA SUPERFICIAL: com um pincel, remova a poeira e a sujeira das partes acessíveis.
2) RETIRADA DE CÉDULA ENROSCADA: a) Pegue uma folha de papel branco e dobre ao meio. b) Desligue o equipamento. c) Insira o papel pela entrada superior, como se fosse contar. d) Com uma das mãos, empurre o papel pela parte superior do equipamento. e) Com a outra mão, gire a roldana inferior para movimentar o mecanismo e ajudar a liberar a cédula. f) Continue até conseguir retirar a cédula. g) Depois, confira se não ficou outro objeto ou resíduo preso no mecanismo.
Este procedimento de cédula enroscada vale SÓ para a HT 08F / HT-08F PLUS. Não aplique em outro modelo.`
