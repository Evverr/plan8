# How to connect an assistant

Use the star in the top toolbar to ask your assistant to work on the board. For example, you can ask it to put your ideas on sticky notes.

On the home page, open the ☰ menu and choose **AI settings**. If your assistant is already listed, switch it on. Codex and Bitrix24 Cowork each need their command-line app (CLI) installed and signed in on this computer.

## 1. Find your connection details

If your assistant isn’t listed, sign in to your AI service and look for **API**. This is how Plan sends requests to your assistant. Your service may charge separately for these requests.

If you’re unsure what to look for, send this question to the service’s support team.

“I’d like to connect your AI to Plan. Do you support OpenAI Chat Completions with JSON responses? What full API endpoint and model name should I use? Where can I create an API key?”

## 2. Fill in the form in Plan

Choose **Add an assistant**. You’ll see three fields.

**API endpoint**. Copy the full address for sending requests. It usually ends in `/v1/chat/completions`. A link to your chat page won’t work here. For an external service the address must start with `https://`.

**Model name**. Find the model you want in the service’s list and copy its exact API name. Keep all numbers, periods and hyphens.

**API key (if required)**. Create a key in the API Keys section and paste the entire key here. Leave this field empty if the service doesn’t require one.

## Example for Ollama on your computer

If Ollama is already running and you’ve downloaded a model, enter `http://localhost:11434/v1/chat/completions` as the endpoint.

Enter the name of your installed model. For example, if the list shows `gemma4:31b`, copy the whole name including the colon and numbers. Leave the key field empty.

## 3. Check that it works

Choose **Save and enable**. Plan will show your new assistant in the list. Try it on an empty board first.

Click the star, type “Create one yellow sticky note that says Hello” and click **Run**. If the note appears, the assistant is connected and can edit your board.

## What happens to your data

Plan saves the key on the computer running Plan. Only enter it in the key field. Keep it out of chats, support messages and screenshots.

Your assistant receives your request, recent messages and details about selected objects or the visible area of the board. Before sending a request, check that you can share that information with the service.

## If something goes wrong

**The assistant doesn’t respond.** Check the endpoint, model name, model access and account balance. For Ollama, make sure it’s running. To correct the details, remove the assistant you added and add it again.

**The star is unavailable.** Open Plan on the computer running it. Make sure your assistant is enabled in **AI settings**. AI is unavailable in the offline tablet app.

To turn the assistant off, use its switch again. Your settings will be saved.
