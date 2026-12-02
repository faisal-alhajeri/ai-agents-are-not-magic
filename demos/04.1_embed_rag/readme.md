most simple cli agent 
read the openrouter api key from env 
the code must be simplest, just a loop that reads use input and send to llm and then put llm result into the chat 

we will have rag using lancedb 
after the conversation ends (the program ends like the user use ctrl + c) we will run llm call to extract what could be usefull in next conversations and the user may want the agent to remember, will embed and save to lance db 

in each quistion will try to see if we can retrieve from the rag system any thing usefull and augment the generation with it

the goal is to have more advanced rag system
