// ═══════════════════════════════════════════════════════════════════════════
// Base de ASSISTÊNCIA do atendente virtual: o que ele pode orientar o cliente a
// fazer sozinho. Tirada dos manuais (HT-08F PLUS, HT880 MIX e guia rápido da S8000 Plus), dos
// vídeos oficiais da FRT (HT-8000 Plus: limpeza e ajuste do sensor CIS) e de documentos da FRT
// (identificador IC2402 e configuração do ESTERELIZE) dos manuais da HT 09 MIX (rev. 2026) e da HT06 e do procedimento de sensores da AS-1610.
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

═══ MODELO S8000 (também escrito S8000 PLUS, HT S8000 ou HT-S8000: é a mesma máquina) — procedimento oficial da FRT para FALHAS NA CONTAGEM ═══
No painel, a tecla de iniciar se chama RESET/CONFIRM: onde este procedimento diz START, é ela. CUR é a tecla CUR/MENU.
Fazer na ordem, um passo por mensagem, esperando o cliente confirmar:
1) LIMPEZA DO SENSOR CIS: a) Desligue o equipamento e retire o cabo da tomada. b) Com um pano levemente umedecido com álcool, limpe com cuidado o sensor CIS na parte superior e na parte inferior do leitor. c) Espere secar por completo antes de ligar.
2) PAPEL BRANCO: corte uma folha sulfite A4 branca no tamanho de 12 cm de altura por 20 cm de largura.
3) AJUSTE DO SENSOR CIS: a) Com o equipamento ligado, pressione e segure o botão CUR para abrir o menu. b) Selecione a opção 3 – Setting e depois CIS Adjust; pressione CUR de novo. c) Abra a gaveta superior, coloque o papel branco no local indicado e feche a gaveta. d) Digite 1 2 1 2 e pressione CUR para iniciar. e) Aguarde aparecer na tela "Ajuste Sucesso".
4) CÉDULA ROSA: abra a gaveta superior e retire o papel branco. Pegue a cédula rosa que acompanha o manual, coloque na parte superior como numa contagem normal e pressione RESET/CONFIRM (START).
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
Este procedimento de cédula enroscada vale SÓ para a HT 08F / HT-08F PLUS. Não aplique em outro modelo.
═══ MODELO S8000 (S8000 PLUS, HT S8000 — mesma máquina; contadora e validadora) — guia rápido de operação oficial da FRT ═══
PAINEL: CUR/MENU (escolhe a moeda). FUNC (escolhe o modo de trabalho). RESET/CONFIRM (toque rápido inicia ou para a contagem; também confirma o lote). CLEAR/BACK (segurar 3 segundos limpa os dados da contagem). Teclado numérico de 0 a 9 e as setas ▲ (BATCH) e ▼ (PRINT).
MODOS (tecla FUNC e depois o número): 1 MISTO (avalia notas misturadas e detecta falsas). 2 SIN VAL (separa denominação diferente). 3 OLD/NEW (separa versão diferente da mesma denominação). 4 COUNT (só conta, SEM detectar falsificação). 5 MIX ADD (como o MISTO, acumulando o resultado). 6 VAL SEP (conta o valor total exato que o usuário quer obter).
TECLAS NUMÉRICAS (toque rápido, salvo quando diz "segurar"): 0 = liga/desliga a soma (ADD). 1 = classificação por denominação (modo SDCV). 2 = classificação por versão (modo SDC CF). 3 = liga/desliga FACE/ORI. 4 (segurar) = liga/desliga o número de série. 6 (segurar) = contagem automática ou manual. 7 = relatório das notas rejeitadas. 8 = relatório das notas aceitas. 9 = velocidade de contagem.
LOTE: toque em ▲, digite o número do lote no teclado e confirme com RESET/CONFIRM. IMPRESSÃO: toque em ▼ imprime o resultado; segurando ▼ imprime os números de série. Dentro dos relatórios, ▲ e ▼ viram as páginas.
LUZES: a de energia fica vermelha ao ligar e verde quando a máquina está pronta. A luz do recipiente de rejeição pisca enquanto houver nota lá.
COLOCAR AS NOTAS: não contar notas úmidas, muito danificadas, rasgadas, dobradas, encurvadas ou com adesivo. Tirar grampos, clipes, elásticos e moedas. Alinhar o maço e colocar em ordem no compartimento de entrada.
CÓDIGOS DE NOTA REJEITADA (a nota vai para o recipiente de rejeição): FORCE = a imagem demorou para ser digitalizada, pode ser falsa. IR = infravermelho anormal, pode ser falsa. MT = magnético (área do meio) anormal, pode ser falsa. UV = ultravioleta anormal, pode ser falsa. UNKNOW = imagem não reconhecida, pode ser falsa. SIZE = tamanho da imagem incorreto, pode ser falsa. FULL = recipiente cheio. TYPE = denominação diferente. LONG = notas em sequência (encavaladas). ANGLE = nota torta. DB = nota dupla. HOPPER = algo bloqueando o compartimento de entrada.
O QUE FAZER: retire a nota do recipiente de rejeição, confira e passe de novo, bem alinhada. FULL: esvazie o recipiente. HOPPER: tire o que estiver bloqueando a entrada. ANGLE, LONG e DB: alinhe o maço e coloque de novo. Se a mesma nota voltar a ser rejeitada por FORCE, IR, MT, UV, UNKNOW ou SIZE, trate como suspeita: não devolva ao cliente e oriente levar a um banco para análise. Se notas boas forem rejeitadas o tempo todo, siga o procedimento oficial da S8000 para FALHAS NA CONTAGEM (limpeza e ajuste do sensor CIS, acima); se continuar, é assistência.
MENSAGENS DE ERRO NO VISOR (aparecem como "Error Information: Sensor ..." com o desenho da máquina marcando o ponto). Toda limpeza com a máquina DESLIGADA e fora da tomada, com pincel ou a toalha de microfibra que acompanha, sem produto químico:
- Sensor Start (sensor de partida): havia notas no compartimento antes de ligar. Retire as notas da entrada e limpe o sensor de partida.
- Sensor Stacker (sensor do recipiente): retire as notas do recipiente e limpe o sensor do recipiente.
- Sensor RJ (sensor do recipiente de rejeição): retire as notas rejeitadas e limpe o sensor do recipiente de rejeição.
- Sensor RJ Block: notas presas no recipiente de rejeição. Abra o recipiente de rejeição, retire as notas e pressione RESET/CONFIRM (o manual chama de START).
- Sensor RJ Position: o recipiente de rejeição está fora da posição. Recoloque corretamente.
- Sensor POS2R, POS2L, POS3R ou POS3L: abra a máquina (tampa superior, pela tampa de abertura na traseira) e limpe o sensor indicado na mensagem.
- Sensor DCT Block: notas presas no caminho da área de classificação. Abra o recipiente de rejeição, retire as notas e pressione RESET/CONFIRM.
Se o erro continuar depois disso, é assistência.
NÃO ORIENTAR: o parafuso de ajuste da traseira (vem fixado de fábrica para a contagem correta).
ESPECIFICAÇÕES: entrada até 500 notas; recipiente até 200; rejeição até 80. Detecção UV, MG, IR e imagem. Moedas: BRL, USD, EUR, GBP e outras. Visor LCD TFT de 3,5 polegadas, impressora embutida, USB, LAN e porta RJ11 para o visor externo. 100 a 240 V, até 50 W. 10 kg. Acompanha: visor externo, cabo de alimentação, manual, toalha de microfibra e papel de ajuste CIS.

═══ IDENTIFICADOR IC2402 (também escrito IC 2402) — verificador portátil de cédulas — orientação oficial da FRT ═══
O QUE É: um identificador eletrônico portátil (não é caneta de tinta) com luz ultravioleta (UV) e sensor magnético (MG), para verificar cédulas, cartões e documentos.
COMO USAR: aperte o botão de acionamento DURANTE o teste (só encostar a nota, sem acionar, pode não iniciar a leitura).
- Teste UV: aproxime a cédula da luz UV, de preferência num lugar com menos luz direta, e veja as fibras luminescentes do papel brilharem. Em nota falsa feita em papel comum, as fibras costumam faltar ou aparecem pintadas na superfície.
- Teste MG: passe as áreas com tinta magnética da cédula sobre o sensor magnético, no sentido indicado no manual. Se não houver resposta onde deveria, ou se o UV e o MG não baterem, trate a cédula como suspeita.
LEMBRE O CLIENTE: o aparelho ajuda, mas sozinho pode falhar (nota gasta ou falsificação boa). O Banco Central recomenda conferir pelo menos três elementos: marca d'água (contra a luz, o animal e o valor aparecem), alto-relevo (sentir com os dedos) e número que muda de cor (R$ 10, R$ 20 e R$ 200) ou faixa holográfica (R$ 50 e R$ 100), inclinando a nota.
NOTA SUSPEITA: não repassar adiante. Levar a uma agência bancária para análise e pedir o recibo de retenção, como orienta o Banco Central.

═══ ESTERELIZE FRT (também escrito ESTERILIZE) — procedimento oficial da FRT: DESATIVAR O SENSOR DE MOVIMENTO ═══
O sensor de movimento detecta a presença de objetos e inicia o ciclo de esterilização sozinho. Desativando, o acionamento passa a ser manual.
1) Conecte o equipamento na tomada. 2) Pressione e segure o botão 60S por 5 segundos. 3) O equipamento emite um bip, confirmando a configuração.
O procedimento para REATIVAR o sensor não está no documento da FRT: se o cliente pedir, registre no resumo e encaminhe para a equipe técnica.
═══ MODELO HT 09 MIX — MANUAL DE OPERAÇÃO (rev. 2026; complementa o procedimento oficial da HT 09 MIX acima) ═══
OPERAÇÃO: pela tela sensível ao toque ou pelo teclado. CUR (moeda; segurar entra no menu). FUNC (modo de trabalho). 2/AUTO (contagem automática ou manual). ADD (soma ON/OFF). BAT (lote). START (inicia e confirma). CLEAR (zera a tela). 8/OK (mostra o relatório). No menu: 5 ▲, 0 ▼, 7 ◀, 9 ▶; CLEAR/BACK limpa e volta.
MOEDA: toque na área da moeda e escolha; ou toque rápido em CUR, escolha com as setas e salve com START.
MODOS (toque na área do modo ou toques rápidos em FUNC, na ordem MISTO → SIN VAL → OLD/NEW → COUNT): MISTO = conta todas as denominações somando os valores e detecta falsas ou suspeitas. SIN VAL = separa por denominação: qualquer cédula diferente da primeira é detectada. OLD/NEW = separa por denominação e por versão/série. COUNT = só conta a quantidade, SEM detectar falsificação e sem somar valores.
LOTE: toque em BATCH, digite a quantidade e toque em Salvar; ou toque rápido em BAT, digite e salve com START. SOMA: toque em ADD (ou a tecla ADD) para ligar/desligar; ligada, as contagens seguidas são somadas. RELATÓRIO: depois de contar, toque rápido em 8/OK.
MENU DE CONFIGURAÇÃO: engrenagem na tela ou segurar CUR, senha 1212. Use só para o ajuste do procedimento oficial acima; outras calibrações são da assistência.
COLOCAR AS CÉDULAS: maço alinhado e reto no funil, como na figura do manual (maço torto ou espalhado causa erro).
AJUSTE DO FUNIL (vale SÓ para a HT 09 MIX): parafuso de regulagem do funil. Girar para a ESQUERDA reduz o atrito (funil mais solto, "loose"); para a DIREITA aumenta o atrito (mais firme, "tight"). Em geral: cédulas passando duplas ou coladas pedem mais atrito; cédulas que não puxam ou travam pedem menos. Girar um pouco por vez e testar.
AUTOTESTE AO LIGAR: a tela mostra cada componente (Start Sensor, MG Left, MG Middle, MG Right, UV, Speed Sensor, Keyboard, Image Sensor, Clear Sensor). Verde "normal" = OK; vermelho "abnormal" = pode haver algo errado nesse componente. Faça primeiro a LIMPEZA TÉCNICA do procedimento oficial acima e ligue de novo; se continuar vermelho, é assistência.
ERROS DURANTE A CONTAGEM: E1 UV ERROR (cédula suspeita no ultravioleta). E2 DOUBLE ERROR (cédula dupla). E10 IMAGE ERROR (imagem anormal, suspeita). E11 WIDTH ERROR (largura anormal, suspeita). E14 DENOMINATION ERROR (denominação diferente). E15 IMAGE SIGNAL ERROR (sinal da placa de imagem pode estar anormal). E20 MT ERROR (magnético central anormal). E30 IR ERROR (infravermelho anormal). O que fazer: retire a cédula apontada, confira e reconte. Se a mesma cédula voltar a dar erro de UV, imagem, largura, MT ou IR, trate como suspeita. Se der erro com cédulas boas e bem colocadas, faça a limpeza técnica; se continuar (ou E15 repetindo), é assistência.
ACOMPANHA: display externo, cabo, manual, papel e barra de calibração, pano e escova de limpeza.
ESPECIFICAÇÕES: funil 500 cédulas; empilhador 200; cédulas de 50×110 a 90×190 mm; velocidade 1.000 / 1.200 / 1.500 cédulas por minuto; 100–240 V, menos de 75 W; 256×227×252 mm; 4,8 kg; 0 a 40 °C.

═══ MODELO HT06 (também escrito HT 06 ou HT-06) — contadora de cédulas com alimentação traseira — manual de operação ═══
TECLAS: 1/UV, 2/MG, 3/IR (ligam cada detecção de nota suspeita). 0/DD (detecção de tamanho). BATCH (lote). 4/▲ e 7/▼ (escolhem a denominação no modo VALUE). 5/MANU (contagem automática ou manual). 6/ADD (soma). 8/VALUE (modo de valor). 9/CUR (moeda). START (inicia, retoma depois de um alarme e, pressionado, limpa o resultado do visor). Tem tela auxiliar de contagem, ligada atrás.
MODOS: ao ligar entra na CONTAGEM automática. VALUE = conta notas de um único valor mostrando quantidade e valor total; escolha a denominação com ▲ e ▼.
LOTE: pressione BATCH, digite a quantidade (0–9) e pressione BATCH de novo para salvar; a máquina para ao atingir o lote. SOMA (ADD): a nova contagem é somada ao total anterior (no VALUE, soma quantidade e valor de cada denominação).
ALARMES (a máquina para e apita; a nota suspeita é a ÚLTIMA na bandeja de saída): retire essa nota e pressione START para continuar. Valem para DD (tamanho diferente), UV, MG, IR e nota dupla (a detecção de dupla liga sozinha a cada inicialização).
MENSAGENS DURANTE A CONTAGEM: Half note (meia nota suspeita). UV (suspeita no ultravioleta). MG (suspeita no magnético). Double note (notas duplas). Long (nota muito larga). Chain note (notas coladas). Width (nota muito estreita). Angle (nota muito inclinada, entrou desalinhada). Retire a nota, confira e reconte; Angle e Chain note: alinhe o maço e solte as notas grudadas.
COLOCAR AS NOTAS (alimentação traseira): apoie o maço inclinado contra o lado dos roletes e empurre levemente para trás, apoiando no alimentador.
AJUSTE DO ALIMENTADOR (vale SÓ para a HT06): girar para a DIREITA reduz o atrito (alimentador mais solto); para a ESQUERDA aumenta o atrito (mais justo). Em geral: notas passando duplas ou coladas pedem mais atrito; notas que não puxam ou travam pedem menos. Girar um pouco por vez e testar.
ERROS AO LIGAR (autoteste): Hopper ir Err! (sensor de início), Left ir sensor Err! (sensor IR esquerdo), Right ir sensor Err! (sensor IR direito), Middle ir sensor Err! (sensor IR central): sensor coberto. Desligue, tire da tomada e limpe com a escova a poeira ou o que estiver obstruindo o sensor. Stacker ir Err!: sensor da bandeja de saída coberto ou obstruído: limpe e retire o que estiver na bandeja. Big mag Err!: pulsos magnéticos múltiplos: veja se há notas no canal de contagem e retire. UV Err!, IR no calibration! (precisa calibrar no modo de depuração) e Encode ir Err! (disco/sensor de velocidade): é assistência.
CUIDADOS: limpar só desligada e fora da tomada, sem produto líquido ou aerossol. Não desmontar (risco de choque): manutenção é na assistência. Usar só o cabo que acompanha. Não usar em lugar úmido, quente ou perto de líquido.
ACOMPANHA: tela auxiliar de contagem, cabo, manual, rolo de borracha, fusível 2A, chave de fenda, escova de limpeza, correia do motor e placa de borracha.
ESPECIFICAÇÕES: 1.000 cédulas por minuto; detecção UV e MG (com IR, DD e dupla); alimentador 250 notas usadas ou 300 novas; bandeja de saída 200 usadas ou 250 novas; notas de 50×100 a 100×185 mm (papel ou polímero); 110–220 V, até 75 W; 288×248×180 mm; 4,1 kg; 0 a 40 °C.
═══ FRAGMENTADORA N7 (também escrito N 7 ou N-7) da FRT — orientação oficial da FRT: DESTRAVAR A GAVETA ═══
Para destravar a gaveta da fragmentadora N7: aperte a tecla 0 (zero) e depois a tecla OK. Passe exatamente assim, sem inventar outra senha ou sequência. Se a gaveta continuar travada depois disso, é assistência.

═══ MODELO AS-1610 (também escrito AS 1610 ou AS1610) — procedimento oficial da FRT: LIMPEZA DOS SENSORES E DESBLOQUEIO ═══
QUANDO USAR: o visor mostra EC ("Erro code EC": sensor bloqueado por sujeira, moeda ou durex) ou um dos erros E0, E1, E2, E3, E4, E5, E6, E7 ou E8. Todos são resolvidos com este procedimento.
Fazer na ordem, um passo por mensagem, esperando o cliente confirmar:
1) Desligue a chave principal do equipamento e retire o cabo de alimentação da tomada antes de qualquer manutenção.
2) Explique o que procurar: durex, sujeira ou até uma moeda enroscada podem ter caído dentro do equipamento.
3) Abra a tampa: com uma chave de fenda, retire os 2 parafusos laterais de fixação da tampa e 1 parafuso traseiro (perto da chave liga/desliga).
4) Se houver algo bloqueando os sensores (eles ficam sobre a passagem das moedas e na borda do disco), retire. Limpe cada sensor com um pincel com álcool e depois passe uma flanela seca.
5) Feche o equipamento, ligue e faça um teste de contagem. O erro deve sumir do visor e o equipamento volta a funcionar normalmente.
Se o erro continuar depois disso, é assistência.`
